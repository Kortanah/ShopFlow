"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Wordmark, LogoMark } from "@/components/brand";
import { useSession } from "@/components/session";
import { api } from "@/lib/client";
import { toast } from "sonner";
import { NotificationBell } from "@/components/notification-bell";
import { navigate } from "@/lib/router";
import {
  LayoutDashboard,
  Store,
  Inbox,
  ClipboardList,
  Bot,
  PlugZap,
  Settings,
  CreditCard,
  Wallet,
  Moon,
  Sun,
  LogOut,
  Menu,
  ExternalLink,
  BookOpen,
  Boxes,
  Download,
} from "lucide-react";
import { DashboardView } from "@/components/views/dashboard";
import { InboxView } from "@/components/views/inbox";
import { OrdersView } from "@/components/views/orders";
import { AgentBrainView } from "@/components/views/agent-brain";
import { InventoryView } from "@/components/views/inventory";
import { ShopBuilderView } from "@/components/views/shop-builder";
import { IntegrationsView } from "@/components/views/integrations";
import { PaymentsView } from "@/components/views/payments";
import { WalletView } from "@/components/views/wallet";
import { SettingsView } from "@/components/views/settings";

export type DashboardData = {
  stats: { needsYou: number; newOrders: number; agentEnabled: boolean; ordersToday: number; chatsToday: number; revenueToday: number; messagesToday: number };
  shop: { name: string; slug: string; published: boolean; whatsappStatus: string; telegramStatus?: string };
  recentChats?: { id: string; customerName: string; channel: string; status: string; lastMessageAt: string; lastMessage: string }[];
  recentOrders?: { id: string; customerName: string; total: number; status: string; createdAt: string }[];
};

const NAV = [
  { key: "", label: "Dashboard", icon: LayoutDashboard },
  { key: "inbox", label: "Inbox", icon: Inbox, badge: "needsYou" as const },
  { key: "orders", label: "Orders", icon: ClipboardList, badge: "newOrders" as const },
  { key: "agent", label: "Agent brain", icon: Bot },
  { key: "shop", label: "Shop builder", icon: Store },
  { key: "inventory", label: "Inventory", icon: Boxes },
  { key: "payments", label: "Payments", icon: CreditCard },
  { key: "wallet", label: "Wallet", icon: Wallet },
  { key: "integrations", label: "Integrations", icon: PlugZap },
  { key: "settings", label: "Settings", icon: Settings },
];

export function AppShell({ route }: { route: string }) {
  const { user, shop, loading } = useSession();
  const [dash, setDash] = useState<DashboardData | null>(null);
  const [mobileMore, setMobileMore] = useState(false);

  const sub = useMemo(() => route.replace(/^\/app\/?/, ""), [route]);
  const refreshDash = useCallback(async () => {
    try {
      setDash(await api.get<DashboardData>("/api/dashboard"));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (user && shop) refreshDash();
  }, [user, shop, sub, refreshDash]);

  useEffect(() => {
    const t = setInterval(refreshDash, 25000);
    return () => clearInterval(t);
  }, [refreshDash]);

  useEffect(() => {
    if (!loading && !user) navigate("/auth");
    if (!loading && user && !shop) navigate(user.role === "admin" ? "/admin" : "/onboarding");
  }, [loading, user, shop]);

  if (loading || !user || !shop) {
    return (
      <div className="min-h-screen grid place-items-center bg-background">
        <div className="flex flex-col items-center gap-4 animate-pulse">
          <LogoMark size={52} />
          <p className="text-sm text-muted-foreground">Opening your shop…</p>
        </div>
      </div>
    );
  }

  const needsYou = dash?.stats.needsYou ?? 0;
  const newOrders = dash?.stats.newOrders ?? 0;
  const activeItem = NAV.find((n) => n.key === sub) ?? NAV[0];

  const navItem = (item: (typeof NAV)[number], onClick?: () => void) => {
    const badgeCount = item.badge === "needsYou" ? needsYou : item.badge === "newOrders" ? newOrders : 0;
    const active = item.key === sub;
    return (
      <button
        key={item.key}
        onClick={() => {
          navigate(`/app/${item.key}`);
          onClick?.();
        }}
        className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
          active ? "bg-canopy text-canopy-foreground shadow-chunky" : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
        }`}
      >
        <item.icon className={`size-[18px] shrink-0 ${active ? "" : "opacity-80"}`} />
        <span className="flex-1 text-left">{item.label}</span>
        {badgeCount > 0 && (
          <span className="rounded-full bg-marigold px-2 py-0.5 text-[11px] font-bold text-marigold-foreground">{badgeCount}</span>
        )}
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[264px_1fr]">
      {/* ── Desktop sidebar ── */}
      <aside className="sticky top-0 hidden h-screen flex-col border-r bg-sidebar px-4 py-5 lg:flex">
        <button onClick={() => navigate("/app")} className="mb-6 px-2 text-left">
          <Wordmark size={34} />
        </button>
        <nav className="flex flex-1 flex-col gap-1" aria-label="Main">
          {NAV.slice(0, 5).map((n) => navItem(n))}
        </nav>
        <div className="mt-4 flex flex-col gap-1 border-t pt-4">
          {NAV.slice(5).map((n) => navItem(n))}
          <button
            onClick={() => navigate("/docs")}
            className="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
          >
            <BookOpen className="size-[18px] shrink-0 opacity-80" />
            <span className="flex-1 text-left">Documentation</span>
          </button>
          <UserCard />
        </div>
      </aside>

      {/* ── Main column ── */}
      <div className="flex min-h-screen flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur md:px-8">
          <div className="lg:hidden">
            <Sheet open={mobileMore} onOpenChange={setMobileMore}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Open menu">
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 p-4">
                <SheetTitle className="mb-4">
                  <Wordmark size={32} />
                </SheetTitle>
                <nav className="flex flex-col gap-1">
                  {NAV.map((n) => navItem(n, () => setMobileMore(false)))}
                  <button
                    onClick={() => {
                      navigate("/docs");
                      setMobileMore(false);
                    }}
                    className="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
                  >
                    <BookOpen className="size-[18px] shrink-0 opacity-80" />
                    <span className="flex-1 text-left">Documentation</span>
                  </button>
                </nav>
              </SheetContent>
            </Sheet>
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-heading text-lg font-bold leading-tight">{activeItem.label}</h1>
            <p className="hidden truncate text-xs text-muted-foreground sm:block">
              {shop.name} · {shop.published ? "mini shop live" : "mini shop unpublished"}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="hidden gap-2 sm:inline-flex"
            onClick={() => navigate(`/s/${shop.slug}`)}
          >
            <ExternalLink className="size-3.5" />
            View shop
          </Button>
          <AgentStatusChip enabled={dash?.stats.agentEnabled ?? false} />
          <NotificationBell />
          <InstallAppButton />
          <ThemeToggle />
        </header>

        <main className="flex-1 px-4 py-6 md:px-8">
          <PageView sub={sub} dash={dash} refreshDash={refreshDash} />
        </main>
      </div>
    </div>
  );
}

function PageView({ sub, dash, refreshDash }: { sub: string; dash: DashboardData | null; refreshDash: () => Promise<void> }) {
  switch (sub) {
    case "":
      return <DashboardView dash={dash} refreshDash={refreshDash} />;
    case "inbox":
      return <InboxView />;
    case "orders":
      return <OrdersView />;
    case "agent":
      return <AgentBrainView />;
    case "inventory":
      return <InventoryView />;
    case "shop":
      return <ShopBuilderView />;
    case "payments":
      return <PaymentsView />;
    case "wallet":
      return <WalletView />;
    case "integrations":
      return <IntegrationsView />;
    case "settings":
      return <SettingsView />;
    default:
      return (
        <div className="rounded-2xl border bg-card p-10 text-center shadow-chunky">
          <p className="font-heading text-lg font-bold">Page not found</p>
          <Button className="mt-4" onClick={() => navigate("/app")}>
            Back to dashboard
          </Button>
        </div>
      );
  }
}

export function UserCard() {
  const { user, setSession } = useSession();
  if (!user) return null;
  return (
    <div className="mt-2 flex items-center gap-2.5 rounded-xl border bg-card p-2.5">
      <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-canopy font-heading text-sm font-bold text-canopy-foreground">
        {(user.name ?? user.email).slice(0, 1).toUpperCase()}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold leading-tight">{user.name ?? "Shop owner"}</p>
        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="size-8 shrink-0"
        aria-label="Sign out"
        onClick={async () => {
          await api.post("/api/auth/logout");
          setSession({ user: null, shop: null });
          navigate("/");
        }}
      >
        <LogOut className="size-4" />
      </Button>
    </div>
  );
}

function AgentStatusChip({ enabled }: { enabled: boolean }) {
  return (
    <Badge
      variant="outline"
      className={`hidden gap-1.5 rounded-full px-3 py-1.5 md:inline-flex ${
        enabled ? "border-transparent bg-canopy text-canopy-foreground" : "border-marigold/40 bg-marigold/15 text-marigold-foreground dark:text-marigold"
      }`}
    >
      <span className={`size-2 rounded-full ${enabled ? "bg-marigold" : "bg-warning"}`} />
      {enabled ? "Agent on duty" : "Agent paused"}
    </Badge>
  );
}

/** CSS-driven dark mode toggle — no hydration state needed. */
/** "Install app" — put the dashboard on the owner's phone home screen (PWA). */
function InstallAppButton() {
  const [promptEvent, setPromptEvent] = useState<{ prompt: () => Promise<void> } | null>(null);
  const [hint, setHint] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as unknown as { prompt: () => Promise<void> });
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    // iOS and older browsers never fire the event — offer the manual steps instead
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time capability probe
    if (!standalone) setHint(true);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!promptEvent && typeof window !== "undefined" && window.matchMedia("(display-mode: standalone)").matches) return null;

  return (
    <Button
      variant="outline"
      size="sm"
      className="hidden gap-2 sm:inline-flex"
      aria-label="Install the app on your phone"
      onClick={async () => {
        if (promptEvent) {
          setPromptEvent(null);
          await promptEvent.prompt();
        } else {
          toast.info("To put your dashboard on your phone: open the browser menu and choose \u201CAdd to Home Screen\u201D / \u201CInstall app\u201D.");
        }
      }}
    >
      <Download className="size-3.5" />
      <span className="max-md:hidden">Install app</span>
    </Button>
  );
}

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label="Toggle dark mode"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="size-[18px] hidden dark:block" />
      <Moon className="size-[18px] block dark:hidden" />
    </Button>
  );
}
