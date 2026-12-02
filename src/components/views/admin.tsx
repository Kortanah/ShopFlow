"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ThemeToggle, UserCard } from "@/components/views/app-shell";
import { Wordmark } from "@/components/brand";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { api, ApiError, money, timeAgo } from "@/lib/client";
import { slugifySubdomain, validateSubdomain } from "@/lib/channels";
import { navigate } from "@/lib/router";
import { useSession } from "@/components/session";
import { toast } from "sonner";
import {
  Activity, AppWindow, Bot, CheckCircle2, CreditCard, KeyRound, Landmark, LayoutDashboard, Loader2, LockKeyhole, Menu, MessageSquare, MessageSquareText, Package, Pencil, Plus, RefreshCw, RotateCcw, Search, Settings, ShieldCheck, Store, Trash2, TriangleAlert, Users, X, XCircle, Banknote } from "lucide-react";
import { AI_PRESETS } from "@/lib/ai-providers";
import { GATEWAY_PRESETS } from "@/lib/gateways";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { NotificationBell } from "@/components/notification-bell";

type AdminAiConfig = {
  provider: string;
  wire: string | null;
  baseUrl: string;
  model: string;
  allowedModels: string[];
  apiKeySet: boolean;
  apiKeyMask: string | null;
};
type Overview = {
  stats: { users: number; shops: number; conversations: number; orders: number; revenue: number; messages: number; events: number; outbound: number; needsOwner: number };
  recentUsers: { id: string; email: string; name: string | null; role: string; suspended: boolean; createdAt: string }[];
  recentShops: { id: string; name: string; slug: string; published: boolean; whatsappStatus: string; telegramStatus: string; createdAt: string }[];
  ai: AdminAiConfig;
  platform?: AdminPlatformSettings;
};
type AdminUser = {
  id: string; email: string; name: string | null; role: string; suspended: boolean; provider: string; createdAt: string;
  memberships: { role: string; shop: { name: string; slug: string } }[];
  _count: { sessions: number };
};
type AdminShop = {
  id: string; name: string; slug: string; published: boolean; whatsappStatus: string; telegramStatus: string; createdAt: string; logoUrl: string | null;
  members: { user: { email: string; name: string | null } }[];
  _count: { products: number; conversations: number; orders: number };
};


/** Admin sections — rendered as a side nav (desktop) / slide-in menu (mobile). */
const ADMIN_TABS = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "users", label: "Users", icon: Users },
  { key: "shops", label: "Shops", icon: Store },
  { key: "ai", label: "AI model", icon: Bot },
  { key: "meta", label: "Meta app", icon: AppWindow },
  { key: "gateways", label: "Integrations", icon: KeyRound },
  { key: "payouts", label: "Payouts", icon: Banknote },
  { key: "ledger", label: "Ledger", icon: Landmark },
  { key: "events", label: "Events", icon: Activity },
  { key: "data", label: "Data", icon: Package },
  { key: "trash", label: "Trash", icon: Trash2 },
  { key: "platform", label: "Platform", icon: Settings },
];

export function AdminView() {
  const { user, shop, loading } = useSession();
  const [denied, setDenied] = useState(false);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [tab, setTab] = useState("overview");
  const [mobileMore, setMobileMore] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) navigate("/admin/login");
  }, [loading, user]);

  const load = useCallback(async () => {
    try {
      setOverview(await api.get<Overview>("/api/admin/overview"));
      setDenied(false);
    } catch {
      // admin APIs answer 404 for anyone without the admin role — mirror that here
      setDenied(true);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [user, load]);

  if (loading || !user) {
    return <div className="grid min-h-screen place-items-center bg-background"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  }
  if (denied) {
    // Non-admins see the same "not found" experience as any unknown URL. No hints.
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="max-w-sm text-center">
          <p className="font-heading text-5xl font-extrabold text-muted-foreground/40">404</p>
          <p className="mt-3 text-sm text-muted-foreground">This page does not exist.</p>
          <Button className="mt-5 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => navigate("/")}>
            Back to ShopFlow
          </Button>
        </div>
      </div>
    );
  }

  const activeLabel = ADMIN_TABS.find((t) => t.key === tab)?.label ?? "Overview";

  const adminNavItem = (item: (typeof ADMIN_TABS)[number], onClick?: () => void) => {
    const active = item.key === tab;
    return (
      <button
        key={item.key}
        onClick={() => {
          setTab(item.key);
          // switch cleanly: start the section at the top instead of landing mid-page
          window.scrollTo(0, 0);
          onClick?.();
        }}
        className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
          active ? "bg-canopy text-canopy-foreground shadow-chunky" : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
        }`}
      >
        <item.icon className={`size-[18px] shrink-0 ${active ? "" : "opacity-80"}`} />
        <span className="flex-1 text-left">{item.label}</span>
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[264px_1fr]">
      {/* ── Desktop side nav ── */}
      <aside className="sticky top-0 hidden h-screen flex-col border-r bg-sidebar px-4 py-5 lg:flex">
        <button onClick={() => navigate("/admin")} className="mb-4 px-2 text-left">
          <Wordmark size={34} />
        </button>
        <div className="mb-5 px-2">
          <Badge className="gap-1.5 rounded-full bg-foreground px-3 py-1 text-[11px] font-bold text-background">
            <ShieldCheck className="size-3" /> PLATFORM ADMIN
          </Badge>
        </div>
        <nav className="flex flex-1 flex-col gap-1" aria-label="Admin sections">
          {ADMIN_TABS.map((t) => adminNavItem(t))}
        </nav>
        <div className="mt-4 border-t pt-4">
          <UserCard />
        </div>
      </aside>

      {/* ── Main column ── */}
      <div className="flex min-h-screen flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur md:px-8">
          <div className="lg:hidden">
            <Sheet open={mobileMore} onOpenChange={setMobileMore}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Open admin menu">
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 p-4">
                <SheetTitle className="mb-2">
                  <Wordmark size={32} />
                </SheetTitle>
                <div className="mb-4">
                  <Badge className="gap-1.5 rounded-full bg-foreground px-3 py-1 text-[11px] font-bold text-background">
                    <ShieldCheck className="size-3" /> PLATFORM ADMIN
                  </Badge>
                </div>
                <nav className="flex flex-col gap-1">
                  {ADMIN_TABS.map((t) => adminNavItem(t, () => setMobileMore(false)))}
                </nav>
                <div className="mt-4 border-t pt-4">
                  <UserCard />
                </div>
              </SheetContent>
            </Sheet>
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-heading text-lg font-bold leading-tight">{activeLabel}</h1>
            <p className="hidden truncate text-xs text-muted-foreground sm:block">Platform administration</p>
          </div>
          <Button variant="outline" size="sm" className="gap-2 bg-card" onClick={load}>
            <RefreshCw className="size-3.5" />
            <span className="max-sm:hidden">Refresh</span>
          </Button>
          <NotificationBell />
          <ThemeToggle />
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8">
          {/* Tabs stay mounted and just show/hide (data-[state=inactive]:hidden):
              remounting on every click unmounted the previous section and
              refetched from scratch — the blank flash + scroll jump read as a
              "glitch" in the side menu. */}
          <Tabs value={tab} onValueChange={setTab}>
            <TabsContent value="overview" forceMount className="data-[state=inactive]:hidden">
              {overview && <OverviewTab data={overview} />}
            </TabsContent>
            <TabsContent value="users" forceMount className="data-[state=inactive]:hidden"><UsersTab /></TabsContent>
            <TabsContent value="shops" forceMount className="data-[state=inactive]:hidden"><ShopsTab /></TabsContent>
            <TabsContent value="ai" forceMount className="data-[state=inactive]:hidden">{overview && <AiTab ai={overview.ai} onSaved={load} />}</TabsContent>
            <TabsContent value="meta" forceMount className="data-[state=inactive]:hidden"><MetaTab /></TabsContent>
            <TabsContent value="gateways" forceMount className="data-[state=inactive]:hidden"><GatewaysTab /></TabsContent>
            <TabsContent value="payouts" forceMount className="data-[state=inactive]:hidden"><PayoutsTab /></TabsContent>
            <TabsContent value="ledger" forceMount className="data-[state=inactive]:hidden"><LedgerTab /></TabsContent>
            <TabsContent value="events" forceMount className="data-[state=inactive]:hidden"><EventsTab /></TabsContent>
            <TabsContent value="data" forceMount className="data-[state=inactive]:hidden"><DataTab /></TabsContent>
            <TabsContent value="trash" forceMount className="data-[state=inactive]:hidden"><TrashTab /></TabsContent>
            <TabsContent value="platform" forceMount className="data-[state=inactive]:hidden"><PlatformTab /></TabsContent>
          </Tabs>
        </main>
      </div>
    </div>
  );
}

function StatCard({ label, value, icon: Icon, tint }: { label: string; value: string | number; icon: React.ComponentType<{ className?: string }>; tint: string }) {
  return (
    <div className="rounded-2xl border-2 bg-card p-4 shadow-chunky">
      <div className={`mb-2.5 grid size-9 place-items-center rounded-lg ${tint}`}>
        <Icon className="size-4.5" />
      </div>
      <p className="font-heading text-2xl font-bold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function OverviewTab({ data }: { data: Overview }) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Users" value={data.stats.users} icon={Users} tint="text-canopy bg-canopy/10" />
        <StatCard label="Shops" value={data.stats.shops} icon={Store} tint="text-canopy bg-canopy/10" />
        <StatCard label="Conversations" value={data.stats.conversations} icon={MessageSquare} tint="text-marigold-foreground dark:text-marigold bg-marigold/20" />
        <StatCard label="Orders" value={data.stats.orders} icon={Package} tint="text-marigold-foreground dark:text-marigold bg-marigold/20" />
        <StatCard label="Platform revenue" value={money(data.stats.revenue)} icon={Package} tint="text-canopy bg-canopy/10" />
        <StatCard label="Messages stored" value={data.stats.messages} icon={MessageSquare} tint="text-canopy bg-canopy/10" />
        <StatCard label="Webhook events" value={data.stats.events} icon={Activity} tint="text-canopy bg-canopy/10" />
        <StatCard label="Outbound sends" value={data.stats.outbound} icon={Activity} tint="text-canopy bg-canopy/10" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 rounded-3xl border-2 bg-card p-5 shadow-chunky">
          <p className="mb-3 font-heading font-bold">Newest users</p>
          <div className="space-y-1.5">
            {data.recentUsers.map((u) => (
              <div key={u.id} className="flex items-center justify-between rounded-xl border bg-background px-3 py-2 text-sm">
                <span className="min-w-0 truncate">{u.name ?? u.email}</span>
                <Badge variant="outline" className={`rounded-full ${u.role === "admin" ? "border-transparent bg-foreground text-background" : ""}`}>{u.role}</Badge>
              </div>
            ))}
          </div>
        </div>
        <div className="min-w-0 rounded-3xl border-2 bg-card p-5 shadow-chunky">
          <p className="mb-3 font-heading font-bold">Newest shops</p>
          <div className="space-y-1.5">
            {data.recentShops.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-xl border bg-background px-3 py-2 text-sm">
                <span className="min-w-0 truncate font-semibold">{s.name} <span className="font-mono text-xs text-muted-foreground">/{s.slug}</span></span>
                <span className="flex gap-1">
                  <Badge variant="outline" className="rounded-full text-[10px]">{s.whatsappStatus === "connected" ? "WA ✓" : "WA ✗"}</Badge>
                  <Badge variant="outline" className="rounded-full text-[10px]">{s.telegramStatus === "connected" ? "TG ✓" : "TG ✗"}</Badge>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Text filter shared by the admin tables — one search box, client-side matching. */
function TableFilter({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <label className="relative block w-full max-w-xs">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} className="h-9 pl-9" />
    </label>
  );
}

/** Status chips shared by the admin tables — "all" plus one chip per value. */
function ChipFilter({ options, value, onChange, label }: { options: string[]; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {["all", ...options].map((o) => (
        <button
          key={o}
          onClick={() => onChange(o)}
          className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize transition-colors ${
            value === o ? "border-canopy bg-canopy text-canopy-foreground" : "bg-background text-muted-foreground hover:text-foreground"
          }`}
        >
          {o === "all" ? "All" : o.replace("_", " ")}
        </button>
      ))}
    </div>
  );
}

function UsersTab() {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ users: AdminUser[] }>(`/api/admin/users?q=${encodeURIComponent(q)}`);
      setUsers(res.users);
    } catch {
      toast.error("Could not load users");
    }
  }, [q]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  async function patch(id: string, data: Record<string, unknown>) {
    try {
      await api.patch(`/api/admin/users/${id}`, data);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    }
  }

  async function remove(id: string, email: string) {
    if (!confirm(`Delete ${email} permanently? Their shop data is removed too.`)) return;
    try {
      await api.del(`/api/admin/users/${id}`);
      toast.success("User deleted");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    }
  }

  return (
    <div className="rounded-3xl border-2 bg-card shadow-chunky">
      <div className="border-b p-4">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by email or name…" className="max-w-sm" aria-label="Search users" />
      </div>
      <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-3 sm:pl-5">User</TableHead>
            <TableHead className="hidden md:table-cell">Shop</TableHead>
            <TableHead>Role</TableHead>
            <TableHead className="hidden lg:table-cell">Active sessions</TableHead>
            <TableHead className="hidden lg:table-cell">Joined</TableHead>
            <TableHead className="hidden md:table-cell">Status</TableHead>
            <TableHead className="pr-3 text-right sm:pr-5">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(users ?? []).map((u) => (
            <TableRow key={u.id}>
              <TableCell className="pl-3 sm:pl-5">
                <p className="text-sm font-semibold">{u.name ?? "—"}</p>
                <p className="max-w-[9.5rem] truncate text-xs text-muted-foreground sm:max-w-none">{u.email}</p>
              </TableCell>
              <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                {u.memberships.length ? u.memberships.map((m) => `${m.shop.name} (${m.role})`).join(", ") : "—"}
              </TableCell>
              <TableCell>
                <Badge variant="outline" className={`rounded-full px-2 ${u.role === "admin" ? "border-transparent bg-foreground text-background" : ""}`}>{u.role}</Badge>
              </TableCell>
              <TableCell className="hidden text-sm lg:table-cell">{u._count.sessions}</TableCell>
              <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">{timeAgo(u.createdAt)}</TableCell>
              <TableCell className="hidden md:table-cell">
                <div className="flex items-center gap-2">
                  <Switch checked={!u.suspended} onCheckedChange={(v) => patch(u.id, { suspended: !v })} aria-label={`Suspend ${u.email}`} />
                  <span className="text-xs text-muted-foreground">{u.suspended ? "Suspended" : "Active"}</span>
                </div>
              </TableCell>
              <TableCell className="pr-2 sm:pr-5">
                <div className="flex justify-end gap-1">
                  <Button variant="outline" size="sm" className="h-7 bg-card px-2 text-xs" onClick={() => patch(u.id, { role: u.role === "admin" ? "user" : "admin" })}>
                    {u.role === "admin" ? "Demote" : "Promote"}
                  </Button>
                  <Button variant="ghost" size="icon" className="size-7 text-destructive" aria-label={`Delete ${u.email}`} onClick={() => remove(u.id, u.email)}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
          {users !== null && users.length === 0 && (
            <TableRow><TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">No users match.</TableCell></TableRow>
          )}
        </TableBody>
      </Table>
      </div>
    </div>
  );
}

function ShopsTab() {
  const [shops, setShops] = useState<AdminShop[] | null>(null);
  const [renaming, setRenaming] = useState<AdminShop | null>(null);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ shops: AdminShop[] }>("/api/admin/shops");
      setShops(res.shops);
    } catch {
      toast.error("Could not load shops");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function patch(id: string, data: Record<string, unknown>) {
    try {
      await api.patch(`/api/admin/shops/${id}`, data);
      await load();
    } catch {
      toast.error("Update failed");
    }
  }

  async function remove(id: string, name: string) {
    if (!confirm(`Delete shop "${name}" and all of its data?`)) return;
    try {
      await api.del(`/api/admin/shops/${id}`);
      toast.success("Shop deleted");
      await load();
    } catch {
      toast.error("Delete failed");
    }
  }

  const f = q.trim().toLowerCase();
  const shopRows = (shops ?? []).filter((s) => !f || [s.name, s.slug, ...s.members.map((m) => m.user.email)].join(" ").toLowerCase().includes(f));

  return (
    <div className="rounded-3xl border-2 bg-card shadow-chunky">
      <div className="border-b p-4">
        <TableFilter value={q} onChange={setQ} placeholder="Filter by shop, web address or owner…" label="Filter shops" />
      </div>
      <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-3 sm:pl-5">Shop</TableHead>
            <TableHead className="hidden lg:table-cell">Owner</TableHead>
            <TableHead className="hidden md:table-cell">Catalog / Chats / Orders</TableHead>
            <TableHead className="hidden md:table-cell">Channels</TableHead>
            <TableHead>Public</TableHead>
            <TableHead className="hidden lg:table-cell">Created</TableHead>
            <TableHead className="pr-3 text-right sm:pr-5">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {shopRows.map((s) => (
            <TableRow key={s.id}>
              <TableCell className="pl-3 sm:pl-5">
                <p className="text-sm font-semibold">{s.name}</p>
                <p className="max-w-[11rem] truncate font-mono text-xs text-muted-foreground sm:max-w-none">{s.slug}.shopflow.app</p>
              </TableCell>
              <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">{s.members.map((m) => m.user.email).join(", ") || "—"}</TableCell>
              <TableCell className="hidden text-sm md:table-cell">{s._count.products} / {s._count.conversations} / {s._count.orders}</TableCell>
              <TableCell className="hidden md:table-cell">
                <div className="flex gap-1">
                  <Badge variant="outline" className={`rounded-full text-[10px] ${s.whatsappStatus === "connected" ? "border-transparent bg-canopy text-canopy-foreground" : ""}`}>WhatsApp</Badge>
                  <Badge variant="outline" className={`rounded-full text-[10px] ${s.telegramStatus === "connected" ? "border-transparent bg-canopy text-canopy-foreground" : ""}`}>Telegram</Badge>
                </div>
              </TableCell>
              <TableCell>
                <Switch checked={s.published} onCheckedChange={(v) => patch(s.id, { published: v })} aria-label={`Publish ${s.name}`} />
              </TableCell>
              <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">{timeAgo(s.createdAt)}</TableCell>
              <TableCell className="pr-3 text-right sm:pr-5">
                <div className="flex justify-end gap-1">
                  <Button variant="outline" size="icon" className="size-7 bg-card" aria-label={`Change web address of ${s.name}`} onClick={() => setRenaming(s)}>
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="size-7 text-destructive" aria-label={`Delete ${s.name}`} onClick={() => remove(s.id, s.name)}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
          {shops !== null && shopRows.length === 0 && (
            <TableRow><TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">{f ? "No shops match the filter." : "No shops yet."}</TableCell></TableRow>
          )}
        </TableBody>
      </Table>
      </div>
      {renaming && <RenameSlugDialog shop={renaming} onClose={() => setRenaming(null)} onSaved={load} />}
    </div>
  );
}

/**
 * Admin-only subdomain rename. Owners can't change their web address anywhere
 * in the app — this dialog is the single sanctioned path.
 */
function RenameSlugDialog({ shop, onClose, onSaved }: { shop: AdminShop; onClose: () => void; onSaved: () => void }) {
  const [slug, setSlug] = useState(shop.slug);
  const [check, setCheck] = useState<{ available: boolean; reason: string | null; suggestions: string[] } | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cleaned = slugifySubdomain(slug);
  const clientError = cleaned === shop.slug ? null : validateSubdomain(cleaned);
  const unchanged = cleaned === shop.slug;

  // live availability against the public check endpoint
  useEffect(() => {
    if (unchanged || cleaned.length < 3) {
      setCheck(null);
      return;
    }
    setChecking(true);
    const t = setTimeout(() => {
      api
        .get<{ available: boolean; reason: string | null; suggestions: string[] }>(`/api/public/subdomain?slug=${encodeURIComponent(cleaned)}`)
        .then(setCheck)
        .catch(() => setCheck(null))
        .finally(() => setChecking(false));
    }, 300);
    return () => clearTimeout(t);
  }, [cleaned, unchanged]);

  const canSave = !unchanged && !clientError && check?.available === true && !checking && !busy;

  async function save() {
    setError("");
    setBusy(true);
    try {
      await api.patch(`/api/admin/shops/${shop.id}`, { slug: cleaned });
      toast.success(`"${shop.name}" moved to ${cleaned}.shopflow.app`);
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not rename");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-3xl sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="font-heading">Change web address</DialogTitle>
          <DialogDescription>
            Move <strong>{shop.name}</strong> to a new subdomain. Owners can&apos;t change this themselves — this is the only place it can happen.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Input value={slug} onChange={(e) => setSlug(slugifySubdomain(e.target.value))} className="font-mono" aria-label="New subdomain" />
            <span className="shrink-0 rounded-xl bg-muted px-2.5 py-2 font-mono text-xs text-muted-foreground">.shopflow.app</span>
          </div>
          <p className={`text-xs ${error ? "font-medium text-destructive" : unchanged ? "text-muted-foreground" : clientError ? "text-destructive" : checking ? "text-muted-foreground" : check?.available ? "text-canopy" : "text-destructive"}`}>
            {error ||
              (unchanged
                ? "Current address — pick a new name to move the shop."
                : clientError ||
                  (checking
                    ? "Checking availability…"
                    : check?.available
                      ? `Available — the mini shop will live at ${cleaned}.shopflow.app.`
                      : check?.reason ?? "Checking availability…"))}
          </p>
          {check && !check.available && check.suggestions.length > 0 && !unchanged && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Free right now:</span>
              {check.suggestions.map((s) => (
                <button key={s} type="button" onClick={() => setSlug(s)} className="rounded-full border bg-card px-2.5 py-1 font-mono text-xs font-semibold text-canopy transition-colors hover:bg-canopy/10">
                  {s}
                </button>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" className="bg-card" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button className="gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" disabled={!canSave} onClick={save}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : "Move shop"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AiTab({ ai, onSaved }: { ai: AdminAiConfig; onSaved: () => void }) {
  const initialProvider = AI_PRESETS.some((p) => p.id === ai.provider) ? ai.provider : "zai";
  const [provider, setProvider] = useState(initialProvider);
  const [wire, setWire] = useState<string>(ai.wire ?? "openai");
  const [baseUrl, setBaseUrl] = useState(ai.baseUrl || (AI_PRESETS.find((p) => p.id === initialProvider)?.baseUrl ?? ""));
  const [model, setModel] = useState(ai.model);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [fetched, setFetched] = useState<string[] | null>(null);
  const [fetching, setFetching] = useState(false);
  const [fetchMsg, setFetchMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmSave, setConfirmSave] = useState(false);

  const preset = AI_PRESETS.find((p) => p.id === provider) ?? AI_PRESETS[0];

  function pickProvider(id: string) {
    setProvider(id);
    setTestResult(null);
    setFetched(null);
    setFetchMsg(null);
    const p = AI_PRESETS.find((x) => x.id === id);
    if (!p) return;
    if (p.wire) setWire(p.wire);
    setBaseUrl(p.baseUrl);
    setModel(p.models[0] ?? "");
  }

  /** Live discovery: ask the provider which models this API key can use. */
  async function fetchModels() {
    setFetching(true);
    setFetchMsg(null);
    try {
      const r = await api.post<{ ok: boolean; models?: string[]; error?: string }>("/api/admin/ai/models", {
        provider,
        wire,
        baseUrl,
        apiKey: apiKey || undefined,
      });
      if (r.ok && r.models?.length) {
        setFetched(r.models);
        setFetchMsg({ ok: true, text: `Found ${r.models.length} models on this key — click one below to select it, or keep typing a name manually.` });
      } else {
        setFetchMsg({ ok: false, text: r.error ?? "The provider returned no models." });
      }
    } catch (e) {
      setFetchMsg({ ok: false, text: e instanceof ApiError ? e.message : "Could not reach the provider." });
    } finally {
      setFetching(false);
    }
  }

  async function save() {
    setBusy(true);
    setTestResult(null);
    try {
      await api.put("/api/admin/settings", {
        ai: { provider, wire, baseUrl, model, apiKey: apiKey || undefined },
      });
      setApiKey("");
      toast.success("AI provider saved — every new agent reply uses it");
      onSaved();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  /** REAL connectivity test through the configuration on screen (falls back to the stored key). */
  async function runTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const r = await api.post<{ ok: boolean; reply?: string; error?: string; provider: string; model: string; ms: number }>(
        "/api/admin/ai-test",
        { provider, wire, baseUrl, model, apiKey: apiKey || undefined }
      );
      if (r.ok) setTestResult({ ok: true, message: `${r.provider} · ${r.model} · ${r.ms}ms — “${(r.reply ?? "").slice(0, 140)}”` });
      else setTestResult({ ok: false, message: r.error ?? "The provider did not answer." });
    } catch (e) {
      setTestResult({ ok: false, message: e instanceof ApiError ? e.message : "Could not reach the provider." });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-5 rounded-3xl border-2 bg-card p-6 shadow-chunky">
      <div>
        <h3 className="flex items-center gap-2 font-heading text-lg font-bold"><Bot className="size-5 text-canopy" /> AI provider</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose a well-known provider (paste its API key) or embed your own AI — a model on your local machine or server — by
          picking a wire format and base URL. The same pipeline powers every shop's agent.
        </p>
      </div>

      {/* Provider picker */}
      <div className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Provider</p>
        <div className="flex flex-wrap gap-2">
          {AI_PRESETS.map((p) => (
            <button
              key={p.id}
              onClick={() => pickProvider(p.id)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                p.id === provider ? "border-canopy bg-canopy text-canopy-foreground" : "bg-background hover:bg-muted"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">API key: {preset.keyHint}</p>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Wire format (how messages are sent)</p>
        <div className="flex flex-wrap gap-2">
          {(["openai", "anthropic", "gemini"] as const).map((w) => (
            <button
              key={w}
              onClick={() => setWire(w)}
              className={`rounded-full border px-3.5 py-1.5 font-mono text-xs transition-colors ${
                w === wire ? "border-canopy bg-canopy text-canopy-foreground" : "bg-background hover:bg-muted"
              }`}
            >
              {w === "openai" ? "OpenAI-compatible" : w === "anthropic" ? "Anthropic (Claude)" : "Google Gemini"}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {wire === "openai" && "POST {base}/chat/completions — works for Z.ai, OpenAI, DeepSeek, Groq, OpenRouter, Ollama, vLLM, LM Studio…"}
          {wire === "anthropic" && "POST {base}/v1/messages — Claude and Claude-compatible gateways."}
          {wire === "gemini" && "POST {base}/models/{model}:generateContent — Google Gemini API."}
        </p>
      </div>

      <div className="space-y-3.5">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold">Base URL *</label>
          <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.openai.com/v1 or http://localhost:11434/v1" className="font-mono text-xs" />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold">Model name *</label>
          <div className="flex gap-2">
            <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder="gpt-4o-mini / llama3.2 / glm-4.6" className="min-w-0 flex-1 font-mono text-xs" />
            <Button type="button" variant="outline" className="shrink-0 gap-1.5 bg-card" onClick={fetchModels} disabled={fetching || (!baseUrl.trim() && !preset.baseUrl)}>
              {fetching ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
              Fetch available models
            </Button>
          </div>
          {(fetched ?? preset.models).length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {(fetched ?? preset.models).map((m) => (
                <button key={m} onClick={() => setModel(m)} className={`rounded-full border px-2.5 py-1 font-mono text-[11px] ${m === model ? "border-canopy bg-canopy/10 text-canopy" : "bg-background hover:bg-muted"}`}>
                  {m}
                </button>
              ))}
            </div>
          )}
          <p className="text-[11px] text-muted-foreground">
            {fetched
              ? `Live list from ${preset.label} — ${fetched.length} models. Or type any other id your server exposes.`
              : "Type the model id, or fetch the live list — uses the key you just typed, or the one already stored."}
          </p>
          {fetchMsg && (
            <p role="status" className={`rounded-xl border px-3 py-2 text-xs font-medium ${fetchMsg.ok ? "border-canopy/30 bg-canopy/10 text-canopy" : "border-destructive/30 bg-destructive/10 text-destructive"}`}>
              {fetchMsg.text}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold">API key {preset.keyOptional ? "(optional)" : "*"}</label>
          <Input
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            type="password"
            autoComplete="off"
            placeholder={ai.apiKeySet ? `Stored ${ai.apiKeyMask ?? "••••"} — paste a new key to replace` : "Paste the provider's API key"}
          />
          <p className="text-[11px] text-muted-foreground">Stored encrypted in the vault — never shown again, never sent to the browser.</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => setConfirmSave(true)} disabled={busy || !baseUrl.trim() || !model.trim()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : "Save AI provider"}
        </Button>
        <Button variant="outline" className="gap-2 bg-card" onClick={runTest} disabled={testing}>
          {testing ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
          Send test prompt
        </Button>
        <p className="text-[11px] text-muted-foreground">Tests the configuration on screen — save it to make it live for every shop.</p>
      </div>
      <ConfirmDialog
        open={confirmSave}
        onOpenChange={setConfirmSave}
        title="Save AI provider?"
        description="Every shop's agent will start using this provider and model for new replies. The existing configuration is replaced."
        confirmLabel="Save provider"
        busy={busy}
        onConfirm={async () => {
          await save();
          setConfirmSave(false);
        }}
      />
      {testResult && (
        <p
          role="status"
          className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[13px] font-medium leading-relaxed ${
            testResult.ok ? "border-canopy/30 bg-canopy/10 text-canopy" : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          {testResult.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <XCircle className="mt-0.5 size-4 shrink-0" />}
          <span>{testResult.message}</span>
        </p>
      )}
    </div>
  );
}

/** Admin config for the platform's Meta app — enables one-tap WhatsApp Embedded Signup for every shop. */
function MetaTab() {
  const [appId, setAppId] = useState("");
  const [configId, setConfigId] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [status, setStatus] = useState<{ secretSet: boolean; secretMask: string; ready: boolean } | null>(null);
  const [vault, setVault] = useState<{ keyFromEnv: boolean; algorithm: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get<{ meta: { appId: string; configId: string; secretSet: boolean; secretMask: string; ready: boolean }; vault?: { keyFromEnv: boolean; algorithm: string } }>(
        "/api/admin/settings"
      )
      .then((s) => {
        setAppId(s.meta.appId ?? "");
        setConfigId(s.meta.configId ?? "");
        setStatus({ secretSet: s.meta.secretSet, secretMask: s.meta.secretMask, ready: s.meta.ready });
        if (s.vault) setVault(s.vault);
      })
      .catch(() => toast.error("Could not load the Meta app settings"));
  }, []);

  async function save() {
    setBusy(true);
    try {
      const res = await api.put<{ meta?: { secretMask: string } }>("/api/admin/settings", {
        meta: { appId: appId.trim(), configId: configId.trim(), appSecret: appSecret.trim() },
      });
      toast.success("Meta app saved — shops now get the official “Connect with Facebook” dialog");
      setStatus((s) => ({ secretSet: true, secretMask: res.meta?.secretMask ?? s?.secretMask ?? "", ready: true }));
      setAppSecret("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-5 rounded-3xl border-2 bg-card p-6 shadow-chunky">
      <div>
        <h3 className="flex items-center gap-2 font-heading text-lg font-bold">
          <AppWindow className="size-5 text-canopy" /> Meta app — WhatsApp Embedded Signup
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Create the Meta app once (docs → “Create an App with Meta”) and every shop owner connects their WhatsApp number
          through Meta's official Facebook dialog — no tokens to paste. Needs the WhatsApp product plus{" "}
          <strong>Facebook Login for Business</strong> with a configuration (config ID) on your app.
        </p>
      </div>

      {status && (
        <Badge variant="outline" className={`rounded-full px-3 py-1 text-xs ${status.ready ? "border-transparent bg-canopy text-canopy-foreground" : "bg-marigold/20 text-marigold-foreground dark:text-marigold border-transparent"}`}>
          {status.ready ? "Embedded Signup ready" : "Not configured — guided credential setup only"}
        </Badge>
      )}

      {/* Secret vault status — everything stored through the admin panel is encrypted at rest */}
      <div className="rounded-2xl border bg-background p-3.5">
        <p className="flex items-center gap-2 text-sm font-bold">
          <LockKeyhole className="size-4 text-canopy" /> Secret vault · {vault?.algorithm ?? "AES-256-GCM"}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Every key, token and secret saved here (Meta app secret, access tokens, Telegram bot tokens, webhook secrets) is
          encrypted at rest with authenticated encryption before it touches the database, and is never returned to any
          browser — only a masked preview. {vault && !vault.keyFromEnv
            ? "The data key currently comes from the development fallback — set the SHOPFLOW_ENCRYPTION_KEY environment variable on your deployment and re-save your secrets to rotate."
            : "The data key is derived from your deployment's SHOPFLOW_ENCRYPTION_KEY, never stored in the database."}
        </p>
        {vault && !vault.keyFromEnv && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-bold text-marigold-foreground">
            <TriangleAlert className="size-3.5" /> Development key in use
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">App ID</p>
          <Input value={appId} onChange={(e) => setAppId(e.target.value)} inputMode="numeric" placeholder="123456789012345" className="font-mono" />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Config ID (Login for Business)</p>
          <Input value={configId} onChange={(e) => setConfigId(e.target.value)} inputMode="numeric" placeholder="123456789012345" className="font-mono" />
        </div>
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">App secret</p>
        <Input
          value={appSecret}
          onChange={(e) => setAppSecret(e.target.value)}
          type="password"
          autoComplete="off"
          placeholder={status?.secretSet ? `saved (${status.secretMask}) — leave blank to keep` : "Paste from App settings → Basic"}
          className="font-mono"
        />
        <p className="text-xs text-muted-foreground">
          Encrypted at rest ({vault?.algorithm ?? "AES-256-GCM"}) and used server-side only — to exchange authorization
          codes and verify webhook signatures. Never sent to browsers. {status?.secretSet ? `Saved: ${status.secretMask}` : ""}
        </p>
      </div>

      <Button className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={save} disabled={busy || !appId.trim() || !configId.trim()}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : "Save Meta app"}
      </Button>
    </div>
  );
}

function EventsTab() {
  const [data, setData] = useState<{
    events: { id: string; channel: string; providerMessageId: string; status: string; error: string | null; receivedAt: string; shop: { name: string; slug: string } | null }[];
    outbound: { id: string; provider: string; state: string; body: string; createdAt: string; shop: { name: string; slug: string } | null }[];
  } | null>(null);
  const [qW, setQW] = useState("");
  const [qO, setQO] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await api.get("/api/admin/events"));
    } catch {
      toast.error("Could not load events");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const fW = qW.trim().toLowerCase();
  const fO = qO.trim().toLowerCase();
  const webhookRows = (data?.events ?? []).filter((e) => !fW || [e.status, e.channel, e.shop?.name ?? "", e.providerMessageId, e.error ?? ""].join(" ").toLowerCase().includes(fW));
  const outboundRows = (data?.outbound ?? []).filter((o) => !fO || [o.state, o.provider, o.shop?.name ?? "", o.body].join(" ").toLowerCase().includes(fO));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="min-w-0 rounded-3xl border-2 bg-card p-5 shadow-chunky">
        <p className="mb-3 font-heading font-bold">Webhook events (all channels)</p>
        <div className="mb-3">
          <TableFilter value={qW} onChange={setQW} placeholder="Filter by shop, channel or status…" label="Filter webhook events" />
        </div>
        <div className="thin-scroll max-h-96 space-y-1.5 overflow-y-auto">
          {webhookRows.map((e) => (
            <div key={e.id} className="rounded-xl border bg-background px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className={`rounded-full px-2 py-0 text-[10px] ${e.status === "processed" ? "border-transparent bg-canopy text-canopy-foreground" : e.status === "failed" ? "border-transparent bg-destructive text-white" : ""}`}>
                  {e.status}
                </Badge>
                <Badge variant="outline" className="rounded-full px-2 py-0 text-[10px]">{e.channel}</Badge>
                <span className="text-muted-foreground">{e.shop?.name ?? "—"}</span>
                <span className="ml-auto shrink-0 text-muted-foreground">{timeAgo(e.receivedAt)}</span>
              </div>
              <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground">{e.providerMessageId}{e.error ? ` · ${e.error}` : ""}</p>
            </div>
          ))}
          {data !== null && webhookRows.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{fW ? "Nothing matches the filter." : "No webhook events yet."}</p>}
        </div>
      </div>
      <div className="min-w-0 rounded-3xl border-2 bg-card p-5 shadow-chunky">
        <p className="mb-3 font-heading font-bold">Outbound deliveries</p>
        <div className="mb-3">
          <TableFilter value={qO} onChange={setQO} placeholder="Filter by shop, provider or text…" label="Filter outbound deliveries" />
        </div>
        <div className="thin-scroll max-h-96 space-y-1.5 overflow-y-auto">
          {outboundRows.map((o) => (
            <div key={o.id} className="rounded-xl border bg-background px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className={`rounded-full px-2 py-0 text-[10px] ${o.state === "read" ? "border-transparent bg-canopy text-canopy-foreground" : o.state === "failed" ? "border-transparent bg-destructive text-white" : ""}`}>
                  {o.state}
                </Badge>
                <Badge variant="outline" className="rounded-full px-2 py-0 text-[10px]">{o.provider}</Badge>
                <span className="text-muted-foreground">{o.shop?.name ?? "—"}</span>
                <span className="ml-auto shrink-0 text-muted-foreground">{timeAgo(o.createdAt)}</span>
              </div>
              <p className="mt-1 truncate">{o.body}</p>
            </div>
          ))}
          {data !== null && outboundRows.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{fO ? "Nothing matches the filter." : "No outbound messages yet."}</p>}
        </div>
      </div>
    </div>
  );
}

type AdminProduct = { id: string; name: string; price: number; stock: number; active: boolean; createdAt: string; shop: { name: string; slug: string } };
type AdminOrder = { id: string; customerName: string; total: number; status: string; source: string; createdAt: string; shop: { name: string; slug: string } };
type AdminConversation = { id: string; customerName: string; customerPhone: string; status: string; channel: string; lastMessageAt: string; shop: { name: string; slug: string } };

const ORDER_STATUSES = ["new", "confirmed", "fulfilled", "cancelled"] as const;

/** Direct view into the platform's database — products, orders and conversations across every shop, editable where it makes sense. */
function DataTab() {
  const [data, setData] = useState<{ products: AdminProduct[]; orders: AdminOrder[]; conversations: AdminConversation[] } | null>(null);
  const [edits, setEdits] = useState<Record<string, { price: string; stock: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [qP, setQP] = useState("");
  const [qO, setQO] = useState("");
  const [qC, setQC] = useState("");
  const [productStatus, setProductStatus] = useState("all");
  const [orderStatus, setOrderChip] = useState("all");
  const [convStatus, setConvStatus] = useState("all");

  const load = useCallback(async () => {
    try {
      const d = await api.get<{ products: AdminProduct[]; orders: AdminOrder[]; conversations: AdminConversation[] }>("/api/admin/data");
      setData(d);
      setEdits(Object.fromEntries(d.products.map((p) => [p.id, { price: String(p.price), stock: String(p.stock) }])));
    } catch {
      toast.error("Could not load platform data");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function saveProduct(p: AdminProduct) {
    const e = edits[p.id];
    setBusy(p.id);
    try {
      await api.patch(`/api/admin/products/${p.id}`, { price: Number(e.price), stock: Number(e.stock), active: p.active === false ? false : undefined });
      toast.success(`${p.name} updated`);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Update failed");
    } finally {
      setBusy(null);
    }
  }

  async function toggleProduct(p: AdminProduct, active: boolean) {
    setBusy(p.id);
    try {
      await api.patch(`/api/admin/products/${p.id}`, { active });
      await load();
    } catch {
      toast.error("Update failed");
    } finally {
      setBusy(null);
    }
  }

  async function setOrderStatus(o: AdminOrder, status: string) {
    setBusy(o.id);
    try {
      await api.patch(`/api/admin/orders/${o.id}`, { status });
      toast.success(`Order → ${status}`);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Update failed");
    } finally {
      setBusy(null);
    }
  }

  if (!data) return <div className="grid h-64 place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  const fP = qP.trim().toLowerCase();
  const fO = qO.trim().toLowerCase();
  const fC = qC.trim().toLowerCase();
  const productRows = data.products.filter((p) => (productStatus === "all" || (productStatus === "active") === p.active) && (!fP || [p.name, p.shop.name].join(" ").toLowerCase().includes(fP)));
  const orderRows = data.orders.filter((o) => (orderStatus === "all" || o.status === orderStatus) && (!fO || [o.customerName, o.shop.name, o.source].join(" ").toLowerCase().includes(fO)));
  const convRows = data.conversations.filter((c) => (convStatus === "all" || c.status === convStatus) && (!fC || [c.customerName, c.customerPhone, c.shop.name, c.channel].join(" ").toLowerCase().includes(fC)));
  const convStatuses = [...new Set(data.conversations.map((c) => c.status))];

  return (
    <div className="space-y-5">
      {/* Products */}
      <div className="overflow-hidden rounded-3xl border-2 bg-card shadow-chunky">
        <p className="border-b bg-sidebar px-5 py-3 font-heading font-bold">Products — every shop ({data.products.length})</p>
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
          <TableFilter value={qP} onChange={setQP} placeholder="Filter by product or shop…" label="Filter products" />
          <ChipFilter options={["active", "inactive"]} value={productStatus} onChange={setProductStatus} label="Filter products by status" />
        </div>
        <div className="thin-scroll max-h-96 overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Shop</TableHead>
                <TableHead className="w-24">Price</TableHead>
                <TableHead className="w-20">Stock</TableHead>
                <TableHead className="w-20">Active</TableHead>
                <TableHead className="w-16" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {productRows.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="max-w-40 truncate font-medium">{p.name}</TableCell>
                  <TableCell className="text-muted-foreground">{p.shop.name}</TableCell>
                  <TableCell>
                    <Input
                      value={edits[p.id]?.price ?? ""}
                      onChange={(ev) => setEdits((s) => ({ ...s, [p.id]: { ...(s[p.id] ?? { stock: String(p.stock) }), price: ev.target.value } }))}
                      inputMode="decimal"
                      className="h-8 w-20 font-mono text-xs"
                      aria-label={`Price of ${p.name}`}
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      value={edits[p.id]?.stock ?? ""}
                      onChange={(ev) => setEdits((s) => ({ ...s, [p.id]: { ...(s[p.id] ?? { price: String(p.price) }), stock: ev.target.value } }))}
                      inputMode="numeric"
                      className="h-8 w-16 font-mono text-xs"
                      aria-label={`Stock of ${p.name}`}
                    />
                  </TableCell>
                  <TableCell>
                    <Switch checked={p.active} onCheckedChange={(v) => toggleProduct(p, v)} disabled={busy === p.id} aria-label={`Toggle ${p.name}`} />
                  </TableCell>
                  <TableCell>
                    <Button size="sm" variant="outline" className="h-8 bg-card" onClick={() => saveProduct(p)} disabled={busy === p.id}>
                      {busy === p.id ? <Loader2 className="size-3 animate-spin" /> : "Save"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {productRows.length === 0 && (
                <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">{fP || productStatus !== "all" ? "Nothing matches the filter." : "No products yet."}</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Orders */}
      <div className="overflow-hidden rounded-3xl border-2 bg-card shadow-chunky">
        <p className="border-b bg-sidebar px-5 py-3 font-heading font-bold">Orders — every shop ({data.orders.length})</p>
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
          <TableFilter value={qO} onChange={setQO} placeholder="Filter by customer, shop or source…" label="Filter orders" />
          <ChipFilter options={[...ORDER_STATUSES]} value={orderStatus} onChange={setOrderChip} label="Filter orders by status" />
        </div>
        <div className="thin-scroll max-h-96 overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Shop</TableHead>
                <TableHead>Total</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orderRows.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="font-medium">{o.customerName}</TableCell>
                  <TableCell className="text-muted-foreground">{o.shop.name}</TableCell>
                  <TableCell className="font-mono text-xs">{money(o.total)}</TableCell>
                  <TableCell><Badge variant="outline" className="rounded-full px-2 py-0 text-[10px]">{o.source}</Badge></TableCell>
                  <TableCell>
                    <select
                      value={o.status}
                      onChange={(ev) => setOrderStatus(o, ev.target.value)}
                      disabled={busy === o.id}
                      aria-label={`Status of order for ${o.customerName}`}
                      className="rounded-lg border bg-background px-2 py-1 text-xs font-semibold"
                    >
                      {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </TableCell>
                </TableRow>
              ))}
              {orderRows.length === 0 && (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">{fO || orderStatus !== "all" ? "Nothing matches the filter." : "No orders yet."}</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Conversations */}
      <div className="overflow-hidden rounded-3xl border-2 bg-card shadow-chunky">
        <p className="border-b bg-sidebar px-5 py-3 font-heading font-bold">Conversations — every shop ({data.conversations.length})</p>
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
          <TableFilter value={qC} onChange={setQC} placeholder="Filter by customer, phone or shop…" label="Filter conversations" />
          <ChipFilter options={convStatuses} value={convStatus} onChange={setConvStatus} label="Filter conversations by status" />
        </div>
        <div className="thin-scroll max-h-96 overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Shop</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last activity</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {convRows.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">
                    {c.customerName}
                    <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">{c.customerPhone}</span>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{c.shop.name}</TableCell>
                  <TableCell><Badge variant="outline" className="rounded-full px-2 py-0 text-[10px] capitalize">{c.channel}</Badge></TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`rounded-full px-2 py-0 text-[10px] ${c.status === "agent" ? "border-transparent bg-canopy text-canopy-foreground" : c.status === "needs_owner" ? "border-transparent bg-marigold text-marigold-foreground" : ""}`}>
                      {c.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{timeAgo(c.lastMessageAt)}</TableCell>
                </TableRow>
              ))}
              {convRows.length === 0 && (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">{fC || convStatus !== "all" ? "Nothing matches the filter." : "No conversations yet."}</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}

/** ── Admin Integrations tab: SMS + payment gateway configs (vault-encrypted) ── */

type GatewayRow = {
  id: string;
  kind: "sms" | "payment";
  provider: string;
  label: string;
  baseUrl: string;
  isActive: boolean;
  feePercent: number | null;
  credentials: Record<string, string>;
  updatedAt: string;
};

type GatewayForm = {
  id?: string;
  provider: string;
  label: string;
  baseUrl: string;
  credentials: Record<string, string>;
  isActive: boolean;
  feePercent: string;
};

function emptyForm(provider: string): GatewayForm {
  return { provider, label: "", baseUrl: "", credentials: {}, isActive: false, feePercent: "" };
}

function GatewayCard({ kind }: { kind: "sms" | "payment" }) {
  const presets = GATEWAY_PRESETS[kind];
  const [rows, setRows] = useState<GatewayRow[] | null>(null);
  const [form, setForm] = useState<GatewayForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<GatewayRow | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ gateways: GatewayRow[] }>("/api/admin/gateways");
      setRows(res.gateways.filter((g) => g.kind === kind));
    } catch {
      toast.error("Could not load gateways");
      setRows([]);
    }
  }, [kind]);

  useEffect(() => {
    void load();
  }, [load]);

  function openNew(id: string) {
    const f = emptyForm(id);
    const preset = presets.find((p) => p.id === id);
    if (preset?.fields.length) f.credentials = Object.fromEntries(preset.fields.map((fl) => [fl.name, ""]));
    setForm(f);
  }

  function openEdit(row: GatewayRow) {
    const preset = presets.find((p) => p.id === row.provider);
    const creds: Record<string, string> = {};
    for (const fl of preset?.fields ?? []) creds[fl.name] = row.credentials[fl.name] ?? "";
    setForm({ id: row.id, provider: row.provider, label: row.label, baseUrl: row.baseUrl, credentials: creds, isActive: row.isActive, feePercent: row.feePercent === null ? "" : String(row.feePercent) });
  }

  function pickProvider(id: string) {
    const preset = presets.find((p) => p.id === id);
    setForm((f) => ({
      ...(f ?? emptyForm(id)),
      provider: id,
      label: f?.label || (preset && preset.id !== "custom" ? preset.label : ""),
      credentials: Object.fromEntries((preset?.fields ?? []).map((fl) => [fl.name, ""])),
    }));
  }

  async function save() {
    if (!form) return;
    setBusy(true);
    try {
      await api.post("/api/admin/gateways", { ...form, kind, feePercent: form.feePercent === "" ? null : form.feePercent });
      toast.success(kind === "sms" ? "SMS gateway saved — credentials encrypted in the vault" : "Payment gateway saved — credentials encrypted in the vault");
      setForm(null);
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: GatewayRow) {
    setBusy(true);
    try {
      await api.del(`/api/admin/gateways?id=${encodeURIComponent(row.id)}`);
      toast.success("Gateway removed");
      setConfirmDelete(null);
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  }

  const activeRow = rows?.find((r) => r.isActive);
  const formPreset = form ? presets.find((p) => p.id === form.provider) : null;

  return (
    <div className="max-w-2xl space-y-5 rounded-3xl border-2 bg-card p-6 shadow-chunky">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-heading text-lg font-bold">
            {kind === "sms" ? <MessageSquareText className="size-5 text-canopy" /> : <CreditCard className="size-5 text-canopy" />}
            {kind === "sms" ? "SMS gateway" : "Payment gateway"}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {kind === "sms"
              ? "Sends order confirmations and alerts by text. Keys are stored encrypted (AES-256-GCM) and never shown again."
              : "Lets shops collect payments through the platform's gateway. Keys are stored encrypted (AES-256-GCM) and never shown again."}
          </p>
        </div>
        <Button variant="outline" className="gap-1.5 bg-card" onClick={() => openNew(presets[0].id)}>
          <Plus className="size-3.5" /> Add
        </Button>
      </div>

      {/* Active summary */}
      <div className="rounded-2xl border bg-background px-4 py-3">
        {activeRow ? (
          <p className="text-sm">
            <span className="font-bold">Active:</span> {activeRow.label || activeRow.provider}
            {kind === "payment" && activeRow.feePercent !== null && (
              <span className="text-muted-foreground"> · platform fee {activeRow.feePercent}%</span>
            )}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            No active gateway yet — add one{kind === "payment" ? " so shops can switch on platform payments." : "."}
          </p>
        )}
      </div>

      {/* Saved rows */}
      {(rows ?? []).map((r) => (
        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3">
          <div>
            <p className="text-sm font-bold">{r.label || r.provider} <Badge variant="outline" className="ml-1.5 rounded-full text-[10px] uppercase">{r.provider}</Badge></p>
            <p className="text-xs text-muted-foreground">
              {r.isActive ? "Active" : "Inactive"}
              {kind === "payment" && r.feePercent !== null ? ` · fee ${r.feePercent}%` : ""}
            </p>
          </div>
          <div className="flex gap-1.5">
            <Button variant="outline" size="sm" className="bg-card" onClick={() => openEdit(r)}>Edit</Button>
            <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirmDelete(r)}>
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        </div>
      ))}
      {rows !== null && rows.length === 0 && !form && (
        <p className="text-sm text-muted-foreground">Nothing configured yet — pick a known gateway or add a custom one.</p>
      )}

      {/* Add / edit form */}
      {form && formPreset && (
        <div className="space-y-4 rounded-2xl border-2 bg-background p-4">
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Gateway</p>
            <div className="flex flex-wrap gap-2">
              {presets.map((p) => (
                <button
                  key={p.id}
                  onClick={() => pickProvider(p.id)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    p.id === form.provider ? "border-canopy bg-canopy text-canopy-foreground" : "bg-card hover:bg-muted"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{formPreset.blurb}</p>
          </div>

          {(form.provider === "custom" || formPreset.needsBaseUrl) && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Gateway name *</label>
              <Input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="My gateway" />
              <label className="mt-2 block text-xs font-semibold">Base URL *</label>
              <Input value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} placeholder="https://payments.example.com/api" className="font-mono text-xs" />
            </div>
          )}

          {formPreset.fields.map((f) => (
            <div key={f.name} className="space-y-1.5">
              <label className="text-xs font-semibold">{f.label}</label>
              <Input
                value={form.credentials[f.name] ?? ""}
                onChange={(e) => setForm({ ...form, credentials: { ...form.credentials, [f.name]: e.target.value } })}
                type={f.secret ? "password" : "text"}
                autoComplete="off"
                placeholder={f.placeholder}
              />
            </div>
          ))}
          <p className="text-[11px] text-muted-foreground">Fields showing •••• are already stored (encrypted) — leave them as-is to keep the saved value.</p>

          {kind === "payment" && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Platform fee % <span className="text-muted-foreground">(charged to shops using this gateway, 0–50)</span></label>
              <Input type="number" min={0} max={50} step="0.5" value={form.feePercent} onChange={(e) => setForm({ ...form, feePercent: e.target.value })} placeholder="2.5" className="max-w-32" />
            </div>
          )}

          <div className="flex items-center justify-between rounded-xl border bg-card px-3.5 py-2.5">
            <span className="text-sm font-semibold">{form.isActive ? "Active" : "Inactive"}</span>
            <Switch checked={form.isActive} onCheckedChange={(v) => setForm({ ...form, isActive: v })} aria-label="Gateway active" />
          </div>
          {form.isActive && kind === "payment" && (
            <p className="text-xs text-muted-foreground">Activating this gateway deactivates other payment gateways — shops only ever see one.</p>
          )}

          <div className="flex gap-2">
            <Button className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => setConfirmSave(true)} disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : "Save gateway"}
            </Button>
            <Button variant="ghost" onClick={() => setForm(null)} disabled={busy}>Cancel</Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmSave}
        onOpenChange={setConfirmSave}
        title="Save this gateway?"
        description="Credentials are encrypted with AES-256-GCM before storage and are never returned to any browser."
        confirmLabel="Save gateway"
        busy={busy}
        onConfirm={async () => {
          await save();
          setConfirmSave(false);
        }}
      />
      <ConfirmDialog
        open={confirmDelete !== null}
        onOpenChange={(v) => !v && setConfirmDelete(null)}
        title={`Remove ${confirmDelete?.label || confirmDelete?.provider || "gateway"}?`}
        description="The stored credentials are deleted with it. Shops relying on it lose platform payments immediately."
        confirmLabel="Remove gateway"
        tone="destructive"
        busy={busy}
        onConfirm={() => {
          if (confirmDelete) void remove(confirmDelete);
        }}
      />
    </div>
  );
}

function GatewaysTab() {
  return (
    <div className="space-y-6">
      <GatewayCard kind="sms" />
      <GatewayCard kind="payment" />
    </div>
  );
}

/** ── Admin Trash: everything any user or admin deleted, restorable ── */

type TrashGroup = { model: string; rows: { id: string; label: string; detail: string; deletedAt: string }[] };

const TRASH_MODEL_LABEL: Record<string, string> = {
  User: "Users",
  Shop: "Shops",
  Product: "Products",
  Order: "Orders",
  Conversation: "Conversations",
  GatewayConfig: "Gateways",
};

function TrashTab() {
  const [groups, setGroups] = useState<TrashGroup[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ groups: TrashGroup[] }>("/api/admin/trash");
      setGroups(res.groups.filter((g) => g.rows.length > 0));
    } catch {
      toast.error("Could not load the trash");
      setGroups([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(model: string, id: string, action: "restore" | "purge") {
    const key = `${model}:${id}`;
    setBusy(key);
    try {
      if (action === "restore") {
        await api.post("/api/admin/trash", { model, id });
        toast.success("Restored — it is back in the app");
      } else {
        // purge: DELETE with a JSON body (the api helper doesn't send bodies on DELETE)
        const res = await fetch("/api/admin/trash", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ model, id }),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error ?? "Purge failed");
        }
        toast.success("Purged forever");
      }
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  if (groups === null) return <div className="grid h-64 place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  const f = q.trim().toLowerCase();
  const visibleGroups = f ? groups.map((g) => ({ ...g, rows: g.rows.filter((r) => [r.label, r.detail ?? ""].join(" ").toLowerCase().includes(f)) })).filter((g) => g.rows.length > 0) : groups;

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border-2 bg-card p-5 shadow-chunky">
        <h3 className="flex items-center gap-2 font-heading text-lg font-bold"><Trash2 className="size-5 text-canopy" /> Trash</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Nothing is ever destroyed outright — every deletion in the app (by a user or an admin) lands here first.
          Restore puts it back into the app; purge removes it permanently.
        </p>
        <div className="mt-3">
          <TableFilter value={q} onChange={setQ} placeholder="Filter the trash…" label="Filter trash" />
        </div>
      </div>

      {groups.length === 0 && (
        <div className="rounded-3xl border-2 border-dashed py-12 text-center">
          <CheckCircle2 className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">The trash is empty.</p>
        </div>
      )}

      {groups.length > 0 && visibleGroups.length === 0 && (
        <div className="rounded-3xl border-2 border-dashed py-12 text-center">
          <p className="text-sm text-muted-foreground">Nothing matches the filter.</p>
        </div>
      )}

      {visibleGroups.map((g) => (
        <div key={g.model} className="overflow-hidden rounded-3xl border-2 bg-card shadow-chunky">
          <p className="border-b bg-sidebar px-5 py-3 font-heading font-bold">{TRASH_MODEL_LABEL[g.model] ?? g.model} ({g.rows.length})</p>
          <div className="divide-y">
            {g.rows.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{r.label}</p>
                  <p className="truncate text-xs text-muted-foreground">{r.detail || "—"} · deleted {timeAgo(r.deletedAt)}</p>
                </div>
                <div className="flex gap-1.5">
                  <Button variant="outline" size="sm" className="gap-1.5 bg-card" disabled={busy === `${g.model}:${r.id}`} onClick={() => act(g.model, r.id, "restore")}>
                    <RotateCcw className="size-3.5" /> Restore
                  </Button>
                  <Button variant="ghost" size="sm" className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={busy === `${g.model}:${r.id}`} onClick={() => act(g.model, r.id, "purge")}>
                    <X className="size-3.5" /> Purge forever
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** ── Admin Platform tab: backend constants, editable without a deploy ── */

type AdminPlatformSettings = {
  maxImagesPerProduct: number;
  maxImageKb: number;
  lowStockThreshold: number;
  siteOrdersEnabled: boolean;
};

function PlatformTab() {
  const [form, setForm] = useState<AdminPlatformSettings | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get<{ platform: AdminPlatformSettings }>("/api/admin/settings")
      .then((s) => setForm(s.platform))
      .catch(() => toast.error("Could not load platform settings"));
  }, []);

  async function save() {
    if (!form) return;
    setBusy(true);
    try {
      const res = await api.put<{ platform: AdminPlatformSettings }>("/api/admin/settings", { platform: form });
      setForm(res.platform);
      toast.success("Platform settings saved — live immediately, no deploy needed");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  if (!form) return <div className="grid h-64 place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  const numField = (label: string, hint: string, key: keyof AdminPlatformSettings, min: number, max: number) => (
    <div className="space-y-1.5">
      <label className="text-xs font-semibold">{label}</label>
      <Input
        type="number"
        min={min}
        max={max}
        value={String(form[key])}
        onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })}
        className="max-w-32"
      />
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );

  return (
    <div className="max-w-2xl space-y-5 rounded-3xl border-2 bg-card p-6 shadow-chunky">
      <div>
        <h3 className="flex items-center gap-2 font-heading text-lg font-bold"><Settings className="size-5 text-canopy" /> Platform settings</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Values that used to live in backend code, now editable here — they apply everywhere instantly.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {numField("Photos per product", "Upload limit for every shop (cost control).", "maxImagesPerProduct", 1, 10)}
        {numField("Photo size cap (KB)", "Larger uploads are rejected — keeps pages light.", "maxImageKb", 50, 2048)}
        {numField("Low-stock threshold", "Inventory flags a product below this count.", "lowStockThreshold", 0, 999)}
      </div>

      <div className="flex items-center justify-between rounded-2xl border bg-background px-4 py-3">
        <div>
          <p className="text-sm font-bold">In-app ordering on mini shops</p>
          <p className="text-xs text-muted-foreground">Visitors can order through the app (and pay) instead of only WhatsApp.</p>
        </div>
        <Switch checked={form.siteOrdersEnabled} onCheckedChange={(v) => setForm({ ...form, siteOrdersEnabled: v })} aria-label="In-app ordering" />
      </div>

      <Button className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={save} disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : "Save platform settings"}
      </Button>
    </div>
  );
}

/* ── Payouts: platform-collected money per shop + the withdrawal queue ── */

type PayoutsData = {
  gateway: { provider: string; label: string; feePercent: number | null } | null;
  shops: { id: string; name: string; slug: string; currency: string; usePlatformPayments: boolean; salesGross: number; fees: number; balance: number; onHold: number; pending: number; owed: number }[];
  withdrawals: { id: string; shop: string; slug: string; amount: number; currency: string; status: string; details: { type?: string; holderName?: string; bankName?: string; accountNumber?: string; accountName?: string; network?: string; phoneNumber?: string; mobileMoney?: string; note?: string } | null; adminNote: string | null; createdAt: string; processedAt: string | null }[];
};

/** ── Admin Ledger tab: every ledger entry — money in, money out, fees, holds ── */

type LedgerEntryRow = { id: string; type: string; status: string; amount: number; currency: string; note: string | null; createdAt: string; shop: { name: string; slug: string } };

function LedgerTab() {
  const [data, setData] = useState<{ summary: { totalIn: number; totalOut: number; fees: number; held: number }; entries: LedgerEntryRow[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [typeF, setTypeF] = useState("all");
  const [statusF, setStatusF] = useState("all");

  const load = useCallback(async () => {
    try {
      setData(await api.get("/api/admin/ledger"));
    } catch {
      toast.error("Could not load the ledger");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function release(ids: string[]) {
    setBusy(true);
    try {
      const res = await api.post<{ released: number }>("/api/admin/ledger", { action: "release", ids });
      toast.success(`Released ${res.released} ${res.released === 1 ? "entry" : "entries"} — the shop can withdraw that money now`);
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Release failed");
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <div className="grid h-64 place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  const f = q.trim().toLowerCase();
  const rows = data.entries.filter(
    (e) => (typeF === "all" || e.type === typeF) && (statusF === "all" || e.status === statusF) && (!f || [e.note ?? "", e.shop.name, e.type, e.status].join(" ").toLowerCase().includes(f))
  );
  const pendingIds = rows.filter((e) => e.status === "pending").map((e) => e.id);

  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-heading text-lg font-bold">Transaction ledger</h3>
        <p className="text-sm text-muted-foreground">
          Every movement of money through the platform — payments in, fees kept, payouts sent. Platform-collected payments land on hold; release them
          here and the shop can withdraw.
        </p>
      </div>

      {/* Totals */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="rounded-2xl border-2 p-5 shadow-chunky">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Money in (customers)</p>
          <p className="mt-1 font-heading text-xl font-bold text-canopy">{money(data.summary.totalIn)}</p>
        </Card>
        <Card className="rounded-2xl border-2 p-5 shadow-chunky">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Money out (payouts)</p>
          <p className="mt-1 font-heading text-xl font-bold text-destructive">{money(data.summary.totalOut)}</p>
        </Card>
        <Card className="rounded-2xl border-2 p-5 shadow-chunky">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Platform fees kept</p>
          <p className="mt-1 font-heading text-xl font-bold">{money(data.summary.fees)}</p>
        </Card>
        <Card className="rounded-2xl border-2 p-5 shadow-chunky">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">On hold (not withdrawable)</p>
          <p className="mt-1 font-heading text-xl font-bold text-marigold-foreground">{money(data.summary.held)}</p>
        </Card>
      </div>

      <div className="overflow-hidden rounded-3xl border-2 bg-card shadow-chunky">
        <p className="border-b bg-sidebar px-5 py-3 font-heading font-bold">Ledger entries ({rows.length})</p>
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
          <TableFilter value={q} onChange={setQ} placeholder="Filter by shop, note or type…" label="Filter ledger" />
          <ChipFilter options={["sale", "fee", "payout", "adjustment"]} value={typeF} onChange={setTypeF} label="Filter ledger by type" />
          <ChipFilter options={["pending", "available"]} value={statusF} onChange={setStatusF} label="Filter ledger by status" />
          {pendingIds.length > 0 && (
            <Button size="sm" className="ml-auto gap-1.5 bg-canopy text-canopy-foreground hover:bg-canopy/90" disabled={busy} onClick={() => release(pendingIds)}>
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Banknote className="size-3.5" />}
              Release all on hold ({pendingIds.length})
            </Button>
          )}
        </div>
        <div className="thin-scroll max-h-[32rem] overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Shop</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{timeAgo(e.createdAt)}</TableCell>
                  <TableCell className="text-sm font-medium">{e.shop.name}</TableCell>
                  <TableCell className="max-w-72 truncate text-xs text-muted-foreground">{e.note ?? "—"}</TableCell>
                  <TableCell className={`whitespace-nowrap text-right font-mono text-sm font-bold ${e.amount >= 0 ? "text-canopy" : "text-destructive"}`}>
                    {e.amount >= 0 ? "+" : ""}{money(e.amount, e.currency)}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`rounded-full px-2 py-0 text-[10px] ${e.status === "pending" ? "border-transparent bg-marigold text-marigold-foreground" : ""}`}>
                      {e.status === "pending" ? "on hold" : "available"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {e.status === "pending" && (
                      <Button size="sm" variant="outline" className="h-8 bg-card" disabled={busy} onClick={() => release([e.id])}>
                        Release
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">{q || typeF !== "all" || statusF !== "all" ? "Nothing matches the filter." : "No ledger entries yet."}</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}

function PayoutsTab() {
  const [data, setData] = useState<PayoutsData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await api.get<PayoutsData>("/api/admin/payouts"));
    } catch {
      toast.error("Could not load payouts");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(id: string, action: "paid" | "rejected") {
    setBusy(id);
    try {
      await api.post("/api/admin/payouts", { id, action, note: action === "rejected" ? "Rejected by admin" : "" });
      toast.success(action === "paid" ? "Marked paid — the ledger entry drops the shop's balance" : "Rejected — the amount returns to the shop's balance");
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not update the withdrawal");
    } finally {
      setBusy(null);
    }
  }

  if (!data) return <div className="grid h-48 place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  const pending = data.withdrawals.filter((w) => w.status === "pending");
  const processed = data.withdrawals.filter((w) => w.status !== "pending");
  const f = q.trim().toLowerCase();
  const balanceRows = data.shops.filter((s) => (s.salesGross > 0 || s.pending > 0 || s.usePlatformPayments) && (!f || [s.name, s.usePlatformPayments ? "platform payments" : "own paystack"].join(" ").toLowerCase().includes(f)));
  const collected = data.shops.reduce((sum, s) => sum + s.salesGross, 0);
  const owedTotal = data.shops.reduce((sum, s) => sum + s.owed, 0);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-heading text-lg font-bold">Payouts</h3>
        <p className="text-sm text-muted-foreground">
          {data.gateway ? `Payments collected with the platform's ${data.gateway.label || data.gateway.provider}${data.gateway.feePercent ? ` (fee ${data.gateway.feePercent}%` : ""})` : "No payment gateway is active yet"} — shops withdraw what's owed to them here.
        </p>
      </div>

      {/* Totals */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="rounded-2xl border-2 p-5 shadow-chunky">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Collected (gross)</p>
          <p className="mt-1 font-heading text-xl font-bold">{money(collected, "USD")}</p>
        </Card>
        <Card className="rounded-2xl border-2 p-5 shadow-chunky">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Owed to shops now</p>
          <p className="mt-1 font-heading text-xl font-bold">{money(owedTotal, "USD")}</p>
        </Card>
        <Card className="rounded-2xl border-2 p-5 shadow-chunky">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Withdrawal requests</p>
          <p className="mt-1 font-heading text-xl font-bold">{pending.length}</p>
        </Card>
      </div>

      {/* Per-shop balances */}
      <div className="flex flex-wrap items-center gap-2">
        <TableFilter value={q} onChange={setQ} placeholder="Filter by shop or payment mode…" label="Filter shop balances" />
      </div>
      <div className="overflow-x-auto rounded-3xl border-2 bg-card shadow-chunky">
        <Table>
          <TableHeader>
            <TableRow className="bg-secondary/60">
              <TableHead>Shop</TableHead>
              <TableHead className="text-right">Sales</TableHead>
              <TableHead className="text-right">Fees</TableHead>
              <TableHead className="text-right">On hold</TableHead>
              <TableHead className="text-right">Pending</TableHead>
              <TableHead className="text-right">Available</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {balanceRows.map((s) => (
              <TableRow key={s.id}>
                <TableCell>
                  <p className="font-bold">{s.name}</p>
                  <p className="text-xs text-muted-foreground">{s.usePlatformPayments ? "platform payments on" : "own Paystack"}</p>
                </TableCell>
                <TableCell className="text-right">{money(s.salesGross, s.currency)}</TableCell>
                <TableCell className="text-right text-muted-foreground">{s.fees ? money(s.fees, s.currency) : "—"}</TableCell>
                <TableCell className="text-right text-marigold-foreground">{s.onHold ? money(s.onHold, s.currency) : "—"}</TableCell>
                <TableCell className="text-right">{s.pending ? money(s.pending, s.currency) : "—"}</TableCell>
                <TableCell className="text-right font-heading font-bold">{money(s.owed, s.currency)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Withdrawal queue */}
      <div className="space-y-3">
        <h4 className="font-heading text-base font-bold">Withdrawal requests</h4>
        {pending.length === 0 && <p className="rounded-2xl border-2 border-dashed px-4 py-6 text-center text-sm text-muted-foreground">Nothing waiting — all requests processed.</p>}
        {pending.map((w) => (
          <div key={w.id} className="rounded-2xl border-2 bg-card p-4 shadow-chunky">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-heading text-base font-bold">{w.shop} — {money(w.amount, w.currency)}</p>
                <p className="text-xs text-muted-foreground">Requested {timeAgo(w.createdAt)}</p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" className="gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" disabled={busy === w.id} onClick={() => act(w.id, "paid")}>
                  <Banknote className="size-3.5" /> Mark paid
                </Button>
                <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" disabled={busy === w.id} onClick={() => act(w.id, "rejected")}>
                  Reject
                </Button>
              </div>
            </div>
            {w.details && (
              <div className="mt-2.5 rounded-xl border bg-background px-3 py-2 text-xs">
                {w.details.type === "momo" ? (
                  <p><span className="font-bold">Mobile money:</span> {[w.details.network, w.details.phoneNumber].filter(Boolean).join(" ")} {w.details.holderName ? `(${w.details.holderName})` : ""}</p>
                ) : w.details.type === "bank" ? (
                  <p><span className="font-bold">Bank:</span> {w.details.bankName} · {w.details.accountNumber ?? ""} {w.details.holderName ? `(${w.details.holderName})` : ""}</p>
                ) : (
                  <>
                    {w.details.bankName && <p><span className="font-bold">Bank:</span> {w.details.bankName} · {w.details.accountNumber ?? ""} {w.details.accountName ? `(${w.details.accountName})` : ""}</p>}
                    {w.details.mobileMoney && <p><span className="font-bold">Mobile money:</span> {w.details.mobileMoney}</p>}
                  </>
                )}
                {w.details.note && <p className="mt-0.5 text-muted-foreground">{w.details.note}</p>}
              </div>
            )}
          </div>
        ))}
        {processed.length > 0 && (
          <div className="rounded-2xl border bg-card px-4 py-3">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Processed recently</p>
            {processed.slice(0, 8).map((w) => (
              <div key={w.id} className="flex items-center justify-between border-t py-1.5 text-sm first:border-t-0">
                <span>{w.shop} · {money(w.amount, w.currency)}</span>
                <span className={`text-xs font-bold ${w.status === "paid" ? "text-canopy" : "text-destructive"}`}>{w.status === "paid" ? "paid" : "rejected"} · {timeAgo(w.processedAt ?? w.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
