"use client";

import { useEffect } from "react";
import { useHashRoute } from "@/lib/router";
import { SessionProvider } from "@/components/session";
import { LandingView } from "@/components/views/landing";
import { AuthView } from "@/components/views/auth-view";
import { OnboardingView } from "@/components/views/onboarding";
import { AppShell } from "@/components/views/app-shell";
import { MiniShopView } from "@/components/views/mini-shop";

export function ShopFlowApp() {
  const route = useHashRoute();

  useEffect(() => {
    const titles: Record<string, string> = {
      "/": "ShopFlow — Turn WhatsApp into a Shop, Run by an AI Agent",
      "/auth": "Sign in · ShopFlow",
      "/onboarding": "Set up your shop · ShopFlow",
      "/app": "Dashboard · ShopFlow",
      "/app/shop": "Shop builder · ShopFlow",
      "/app/inbox": "Inbox · ShopFlow",
      "/app/orders": "Orders · ShopFlow",
      "/app/agent": "Agent brain · ShopFlow",
      "/app/flow": "Flow canvas · ShopFlow",
      "/app/integrations": "Integrations · ShopFlow",
      "/app/settings": "Settings · ShopFlow",
    };
    const slugMatch = route.match(/^\/s\/(.+)$/);
    document.title = slugMatch ? "Mini shop · ShopFlow" : (titles[route] ?? "ShopFlow");
  }, [route]);

  return (
    <SessionProvider>
      {route === "/auth" ? (
        <AuthView />
      ) : route === "/onboarding" ? (
        <OnboardingView />
      ) : route.startsWith("/app") ? (
        <AppShell route={route} />
      ) : route.startsWith("/s/") ? (
        <MiniShopView slug={route.slice(3)} />
      ) : (
        <LandingView />
      )}
    </SessionProvider>
  );
}
