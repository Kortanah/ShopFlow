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

/**
 * On first load, figure out which shop (if any) the current URL points at:
 * 1. a real subdomain (shop.shopflow.app with wildcard DNS) → that shop
 * 2. a real path /s/<slug> (shared links) → convert to the SPA hash route
 */
function useSubdomainShop(): { checking: boolean; slug: string | null } {
  const [state, setState] = useState<{ checking: boolean; slug: string | null }>({ checking: false, slug: null });

  useEffect(() => {
    // path-based /s/<slug> → hash route (works when the app is served at a real path)
    const pathMatch = window.location.pathname.match(/^\/s\/([a-z0-9-]+)\/?$/i);
    if (pathMatch) {
      window.location.replace(`/#/s/${pathMatch[1]}`);
      return;
    }

    const host = window.location.hostname.toLowerCase();
    const parts = host.split(".").filter(Boolean);
    const isLocal = host === "localhost" || host === "127.0.0.1" || host.endsWith(".local") || /^\d+\.\d+\.\d+\.\d+$/.test(host);
    // a subdomain = more than 2 labels, first label not a known system host
    const systemLabels = new Set(["www", "app", "preview-9000.cobe.io"]);
    const hasSubdomain = parts.length >= 3 && !isLocal && !systemLabels.has(parts[0]);

    if (!hasSubdomain) return;
    queueMicrotask(() => setState({ checking: true, slug: null }));
    api
      .get<{ slug: string | null }>(`/api/public/shop-by-host?host=${encodeURIComponent(host)}`)
      .then((res) => setState({ checking: false, slug: res.slug }))
      .catch(() => setState({ checking: false, slug: null }));
  }, []);

  return state;
}

export function ShopFlowApp() {
  const route = useHashRoute();
  const sub = useSubdomainShop();

  useEffect(() => {
    const titles: Record<string, string> = {
      "/": "ShopFlow — Turn WhatsApp & Telegram into a Shop, Run by an AI Agent",
      "/auth": "Sign in · ShopFlow",
      "/onboarding": "Set up your shop · ShopFlow",
      "/docs": "Documentation · ShopFlow",
      "/app": "Dashboard · ShopFlow",
      "/app/shop": "Shop builder · ShopFlow",
      "/app/inbox": "Inbox · ShopFlow",
      "/app/orders": "Orders · ShopFlow",
      "/app/agent": "Agent brain · ShopFlow",
      "/app/flow": "Flow canvas · ShopFlow",
      "/app/integrations": "Integrations · ShopFlow",
      "/app/settings": "Settings · ShopFlow",
      "/admin": "ShopFlow",
    };
    const slugMatch = route.match(/^\/s\/(.+)$/);
    document.title = slugMatch ? "Mini shop · ShopFlow" : (titles[route] ?? "ShopFlow");
  }, [route]);

  // A real subdomain host renders that shop directly (no hash route needed).
  const subdomainView = sub.checking ? (
    <div className="grid min-h-screen place-items-center bg-background"><div className="size-8 animate-pulse rounded-full bg-canopy/30" /></div>
  ) : sub.slug ? (
    <MiniShopView slug={sub.slug} />
  ) : null;

  return (
    <SessionProvider>
      {subdomainView ?? (route === "/auth" ? (
        <AuthView />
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
      ))}
    </SessionProvider>
  );
}
