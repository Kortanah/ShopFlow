"use client";

import { useEffect, useState } from "react";
import { useHashRoute } from "@/lib/router";
import { api } from "@/lib/client";
import { SessionProvider } from "@/components/session";
import { LandingView } from "@/components/views/landing";
import { AuthView } from "@/components/views/auth-view";
import { OnboardingView } from "@/components/views/onboarding";
import { AppShell } from "@/components/views/app-shell";
import { MiniShopView } from "@/components/views/mini-shop";
import { DocsView } from "@/components/views/docs";
import { AdminView } from "@/components/views/admin";
import { AdminLoginView } from "@/components/views/admin-login";

/**
 * On first load, figure out which shop (if any) the current URL points at:
 * 1. a real subdomain (shop.shopflow.app with wildcard DNS) → that shop
 * 2. a real path /s/<slug> (shared links) → convert to the SPA hash route
 */
function useSubdomainShop(): { checking: boolean; slug: string | null } {
  // Start in "checking" when the host actually is a subdomain, so the very first
  // client render already shows the splash instead of flashing the landing page.
  const [state, setState] = useState<{ checking: boolean; slug: string | null }>(() => ({
    checking: typeof window !== "undefined" && hostHasSubdomain(window.location.hostname),
    slug: null,
  }));

  useEffect(() => {
    // path-based /s/<slug> → hash route (works when the app is served at a real path)
    const pathMatch = window.location.pathname.match(/^\/s\/([a-z0-9-]+)\/?$/i);
    if (pathMatch) {
      window.location.replace(`/#/s/${pathMatch[1]}`);
      return;
    }

    const host = window.location.hostname.toLowerCase();
    if (!hostHasSubdomain(host)) return;
    setState({ checking: true, slug: null });
    api
      .get<{ slug: string | null }>(`/api/public/shop-by-host?host=${encodeURIComponent(host)}`)
      .then((res) => setState({ checking: false, slug: res.slug }))
      .catch(() => setState({ checking: false, slug: null }));
  }, []);

  return state;
}

/** A subdomain = more than 2 host labels, first label not a known system host, not an IP/localhost. */
function hostHasSubdomain(hostname: string): boolean {
  const host = hostname.toLowerCase();
  const parts = host.split(".").filter(Boolean);
  const isLocal = host === "localhost" || host === "127.0.0.1" || host.endsWith(".local") || /^\d+\.\d+\.\d+\.\d+$/.test(host);
  const systemLabels = new Set(["www", "app", "preview-9000.cobe.io"]);
  return parts.length >= 3 && !isLocal && !systemLabels.has(parts[0]);
}

export function ShopFlowApp() {
  const route = useHashRoute();
  const sub = useSubdomainShop();
  // The prerendered HTML is built with the server route snapshot ("/"), so the
  // landing page would flash before the real hash route (dashboard, mini shop)
  // takes over after hydration. Render a neutral splash until we've mounted —
  // first paint is then always the splash, never the wrong view.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  useEffect(() => {
    const titles: Record<string, string> = {
      "/": "ShopFlow — Storefront + AI Sales Agent for WhatsApp & Telegram",
      "/auth": "Sign in · ShopFlow",
      "/onboarding": "Set up your shop · ShopFlow",
      "/docs": "Documentation · ShopFlow",
      "/app": "Dashboard · ShopFlow",
      "/app/shop": "Shop builder · ShopFlow",
      "/app/inbox": "Inbox · ShopFlow",
      "/app/orders": "Orders · ShopFlow",
      "/app/agent": "Agent brain · ShopFlow",
      "/app/inventory": "Inventory · ShopFlow",
      "/app/payments": "Payments · ShopFlow",
      "/app/wallet": "Wallet · ShopFlow",
      "/app/integrations": "Integrations · ShopFlow",
      "/app/settings": "Settings · ShopFlow",
      "/admin": "ShopFlow",
      "/admin/login": "Admin portal · ShopFlow",
    };
    const slugMatch = route.match(/^\/s\/(.+)$/);
    document.title = slugMatch ? "Mini shop · ShopFlow" : (titles[route] ?? "ShopFlow");
  }, [route]);

  // In development there should never be a service worker: a leftover one (from an
  // earlier production build) serves its cached HTML while fresh JS hydrates, which
  // shows up as React hydration mismatches. Purge it on load, then refresh once if
  // this very page was rendered by one.
  useEffect(() => {
    if (process.env.NODE_ENV === "production" || !("serviceWorker" in navigator)) return;
    const sw = navigator.serviceWorker;
    const wasControlled = Boolean(sw.controller);
    void sw
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
    if ("caches" in window) {
      void caches
        .keys()
        .then((keys) => Promise.all(keys.filter((k) => k.startsWith("shopflow-")).map((k) => caches.delete(k))))
        .catch(() => {});
    }
    if (wasControlled) {
      let purged = false;
      try {
        purged = sessionStorage.getItem("sf-sw-purged") === "1";
        sessionStorage.setItem("sf-sw-purged", "1");
      } catch {
        /* private mode — skip the reload guard, still fine without it */
      }
      if (!purged) window.location.reload();
    }
  }, []);

  // In production, register the offline service worker for the WHOLE app — not
  // just mini shops — so the owner dashboard installs cleanly as a PWA on
  // Android, iOS and Windows (Edge/Chrome "Install app"). When a fresh SW takes
  // over a page loaded by an older one, reload once so markup and JS come from
  // the same build (prevents stale-HTML hydration mismatches).
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const sw = navigator.serviceWorker;
    const hadController = Boolean(sw.controller);
    let refreshing = false;
    sw.addEventListener("controllerchange", () => {
      if (!hadController || refreshing) return;
      refreshing = true;
      window.location.reload();
    });
    void sw.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
  }, []);

  // A real subdomain host renders that shop directly (no hash route needed).
  const subdomainView = sub.checking ? (
    <Splash />
  ) : sub.slug ? (
    <MiniShopView slug={sub.slug} />
  ) : null;

  return (
    <SessionProvider>
      {!mounted ? (
        <Splash />
      ) : (subdomainView ?? (route === "/auth" ? (
        <AuthView />
      ) : route === "/admin/login" ? (
        <AdminLoginView />
      ) : route === "/onboarding" ? (
        <OnboardingView />
      ) : route === "/docs" ? (
        <DocsView />
      ) : route === "/admin" ? (
        <AdminView />
      ) : route.startsWith("/app") ? (
        <AppShell route={route} />
      ) : route.startsWith("/s/") ? (
        <MiniShopView slug={route.slice(3)} />
      ) : (
        <LandingView />
      )))}
    </SessionProvider>
  );
}

/** Neutral first paint — shown until the client route resolves after hydration. */
function Splash() {
  return <div className="grid min-h-screen place-items-center bg-background"><div className="size-8 animate-pulse rounded-full bg-canopy/30" /></div>;
}
