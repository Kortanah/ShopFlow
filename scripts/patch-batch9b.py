#!/usr/bin/env python3
"""Batch 9 client side: notification bell (admin+owner), admin Ledger tab,
owner install button + manifest, wallet held balances, chat orientation fixes,
payment success page with countdown."""
import sys

FAILS = []

def rep(path, old, new, count=1):
    with open(path) as fh:
        s = fh.read()
    n = s.count(old)
    if n != count:
        FAILS.append(f"{path}: anchor found {n}x (expected {count}): {old[:80]!r}")
        return
    s = s.replace(old, new)
    with open(path, "w") as fh:
        fh.write(s)
    print(f"ok  {path}: {old.strip().splitlines()[0][:58]!r}")

def wfile(path, content):
    with open(path, "w") as fh:
        fh.write(content)
    print(f"new {path}")

# ── NotificationBell component (shared by admin + owner shells) ──
wfile("src/components/notification-bell.tsx", '''"use client";

import { useCallback, useEffect, useState } from "react";
import { Banknote, Bell, ClipboardList, TriangleAlert, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api, timeAgo } from "@/lib/client";
import { navigate } from "@/lib/router";

type NotificationItem = { id: string; kind: string; title: string; body: string | null; href: string | null; read: boolean; createdAt: string };

const KIND_ICONS: Record<string, typeof Banknote> = {
  order_paid: Banknote,
  order_placed: ClipboardList,
  withdrawal_requested: Wallet,
  ai_error: TriangleAlert,
  payment_failed: TriangleAlert,
};

/**
 * The bell at the top of the admin and owner apps. The API decides what this
 * viewer gets: platform notifications for admins, their shop's for owners.
 */
export function NotificationBell() {
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ unread: number; items: NotificationItem[] }>("/api/notifications");
      setItems(res.items);
      setUnread(res.unread);
    } catch {
      /* signed out or offline — keep the bell quiet */
    }
  }, []);

  useEffect(() => {
    void load();
    const t = window.setInterval(load, 20_000);
    return () => window.clearInterval(t);
  }, [load]);

  async function markAll() {
    try {
      await api.post("/api/notifications", {});
      await load();
    } catch {
      /* ignore */
    }
  }

  function follow(n: NotificationItem) {
    if (n.href) navigate(n.href);
    setOpen(false);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) void load();
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" className="relative size-9 shrink-0 bg-card" aria-label={`Notifications${unread ? ` — ${unread} unread` : ""}`}>
          <Bell className="size-4" />
          {unread > 0 && (
            <span className="absolute -right-1.5 -top-1.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-4 text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 rounded-2xl border-2 p-0 shadow-lift">
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <p className="font-heading text-sm font-bold">Notifications</p>
          {unread > 0 && (
            <button onClick={markAll} className="text-xs font-semibold text-canopy hover:underline">
              Mark all read
            </button>
          )}
        </div>
        <div className="thin-scroll max-h-96 overflow-y-auto p-1.5">
          {items === null ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
          ) : items.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Nothing yet — you&apos;re all caught up.</p>
          ) : (
            items.map((n) => {
              const Icon = KIND_ICONS[n.kind] ?? Bell;
              return (
                <button
                  key={n.id}
                  onClick={() => follow(n)}
                  className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-muted ${n.read ? "" : "bg-canopy/5"}`}
                >
                  <span className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg ${n.kind === "ai_error" ? "bg-destructive/10 text-destructive" : "bg-canopy/10 text-canopy"}`}>
                    <Icon className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold leading-snug">{n.title}</span>
                    {n.body && <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{n.body}</span>}
                    <span className="mt-1 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                      {timeAgo(n.createdAt)}
                      {!n.read && <span className="inline-block size-1.5 rounded-full bg-canopy" aria-label="unread" />}
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
''')

# ── PWA manifest for the owner/admin app (was referenced but missing) ──
wfile("public/manifest.webmanifest", '''{
  "name": "ShopFlow",
  "short_name": "ShopFlow",
  "description": "Run your shop: dashboard, orders, inventory and the AI agent.",
  "start_url": "/",
  "scope": "/",
  "display": "standalone",
  "background_color": "#f7f5ef",
  "theme_color": "#166534",
  "icons": [
    { "src": "/demo/icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "/demo/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable" }
  ]
}
''')

# ── admin.tsx: bell, Ledger tab, on-hold column ──
P = "src/components/views/admin.tsx"
rep(P, 'import { ConfirmDialog } from "@/components/confirm-dialog";',
      'import { ConfirmDialog } from "@/components/confirm-dialog";\nimport { NotificationBell } from "@/components/notification-bell";')
rep(P, "Activity, AppWindow, Bot, CheckCircle2, CreditCard, KeyRound,",
      "Activity, AppWindow, Bot, CheckCircle2, CreditCard, KeyRound, Landmark,")
rep(P, '''  { key: "payouts", label: "Payouts", icon: Banknote },''',
      '''  { key: "payouts", label: "Payouts", icon: Banknote },
  { key: "ledger", label: "Ledger", icon: Landmark },''')
rep(P, '''            <TabsContent value="payouts" forceMount className="data-[state=inactive]:hidden"><PayoutsTab /></TabsContent>''',
      '''            <TabsContent value="payouts" forceMount className="data-[state=inactive]:hidden"><PayoutsTab /></TabsContent>
            <TabsContent value="ledger" forceMount className="data-[state=inactive]:hidden"><LedgerTab /></TabsContent>''')
rep(P, '''          <Button variant="outline" size="sm" className="gap-2 bg-card" onClick={load}>
            <RefreshCw className="size-3.5" />
            <span className="max-sm:hidden">Refresh</span>
          </Button>
          <ThemeToggle />''',
'''          <Button variant="outline" size="sm" className="gap-2 bg-card" onClick={load}>
            <RefreshCw className="size-3.5" />
            <span className="max-sm:hidden">Refresh</span>
          </Button>
          <NotificationBell />
          <ThemeToggle />''')

rep(P, '''function PayoutsTab() {''',
'''/** ── Admin Ledger tab: every ledger entry — money in, money out, fees, holds ── */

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

function PayoutsTab() {''')

rep(P, "  shops: { id: string; name: string; slug: string; currency: string; usePlatformPayments: boolean; salesGross: number; fees: number; balance: number; pending: number; owed: number }[];",
      "  shops: { id: string; name: string; slug: string; currency: string; usePlatformPayments: boolean; salesGross: number; fees: number; balance: number; onHold: number; pending: number; owed: number }[];")

rep(P, '''              <TableHead className="text-right">Fees</TableHead>
              <TableHead className="text-right">Pending</TableHead>
              <TableHead className="text-right">Available</TableHead>''',
'''              <TableHead className="text-right">Fees</TableHead>
              <TableHead className="text-right">On hold</TableHead>
              <TableHead className="text-right">Pending</TableHead>
              <TableHead className="text-right">Available</TableHead>''')

rep(P, '''                <TableCell className="text-right text-muted-foreground">{s.fees ? money(s.fees, s.currency) : "—"}</TableCell>
                <TableCell className="text-right">{s.pending ? money(s.pending, s.currency) : "—"}</TableCell>''',
'''                <TableCell className="text-right text-muted-foreground">{s.fees ? money(s.fees, s.currency) : "—"}</TableCell>
                <TableCell className="text-right text-marigold-foreground">{s.onHold ? money(s.onHold, s.currency) : "—"}</TableCell>
                <TableCell className="text-right">{s.pending ? money(s.pending, s.currency) : "—"}</TableCell>''')

# ── app-shell: bell + install button ──
P = "src/components/views/app-shell.tsx"
rep(P, 'import { api } from "@/lib/client";',
      'import { api } from "@/lib/client";\nimport { toast } from "sonner";\nimport { NotificationBell } from "@/components/notification-bell";')
rep(P, "  Boxes,\n} from \"lucide-react\";",
      "  Boxes,\n  Download,\n} from \"lucide-react\";")
rep(P, '''          <AgentStatusChip enabled={dash?.stats.agentEnabled ?? false} />
          <ThemeToggle />''',
'''          <AgentStatusChip enabled={dash?.stats.agentEnabled ?? false} />
          <NotificationBell />
          <InstallAppButton />
          <ThemeToggle />''')

rep(P, '''export function ThemeToggle() {''',
'''/** "Install app" — put the dashboard on the owner's phone home screen (PWA). */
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
          toast.info("To put your dashboard on your phone: open the browser menu and choose \\u201CAdd to Home Screen\\u201D / \\u201CInstall app\\u201D.");
        }
      }}
    >
      <Download className="size-3.5" />
      <span className="max-md:hidden">Install app</span>
    </Button>
  );
}

export function ThemeToggle() {''')

# ── wallet: held money surfaced ──
P = "src/components/views/wallet.tsx"
rep(P, "  totals: { salesGross: number; fees: number; paidOut: number; pending: number; available: number };",
      "  totals: { salesGross: number; fees: number; paidOut: number; pending: number; onHold: number; available: number };")
rep(P, '''            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              <span>Sales {money(t.salesGross, data.currency)}</span>
              <span>Platform fees {money(t.fees, data.currency)}</span>
              {t.pending > 0 && <span>Processing {money(t.pending, data.currency)}</span>}
              {t.paidOut > 0 && <span>Paid out {money(t.paidOut, data.currency)}</span>}
            </div>''',
'''            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              <span>Sales {money(t.salesGross, data.currency)}</span>
              <span>Platform fees {money(t.fees, data.currency)}</span>
              {t.onHold > 0 && <span className="font-semibold text-marigold-foreground">Waiting for release {money(t.onHold, data.currency)}</span>}
              {t.pending > 0 && <span>Processing {money(t.pending, data.currency)}</span>}
              {t.paidOut > 0 && <span>Paid out {money(t.paidOut, data.currency)}</span>}
            </div>
            {t.onHold > 0 && (
              <p className="rounded-xl border border-marigold/40 bg-marigold/10 px-3 py-2 text-xs leading-relaxed text-marigold-foreground">
                {money(t.onHold, data.currency)} arrived but is held until the platform releases it — you&apos;ll get a notification when it&apos;s ready.
              </p>
            )}''')
rep(P, '''                    <span className="block truncate font-semibold capitalize">{e.type}</span>
                    <span className="block truncate text-xs text-muted-foreground">{e.note ?? "—"} · {timeAgo(e.createdAt)}</span>''',
'''                    <span className="flex items-center gap-1.5">
                      <span className="truncate font-semibold capitalize">{e.type}</span>
                      {e.status === "pending" && (
                        <Badge variant="outline" className="shrink-0 rounded-full border-transparent bg-marigold px-1.5 py-0 text-[9px] text-marigold-foreground">held</Badge>
                      )}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{e.note ?? "—"} · {timeAgo(e.createdAt)}</span>''')

# entry type in wallet data: add status
rep(P, "entries: { id: string; type: string; amount: number; currency: string; note: string | null; createdAt: string }[];",
      "entries: { id: string; type: string; status?: string; amount: number; currency: string; note: string | null; createdAt: string }[];")

# ── agent-brain: tester right, AI left; no more trace tags ──
P = "src/components/views/agent-brain.tsx"
rep(P, '''          {msgs.map((m, i) =>
            m.role === "customer" ? (
              <div key={i} className="flex justify-start">
                <div className="max-w-[85%] rounded-2xl rounded-bl-md border bg-card px-4 py-2.5 text-sm break-words shadow-chunky">{m.content}</div>
              </div>
            ) : (
              <div key={i} className="flex justify-end">
                <div className="max-w-[85%] space-y-1">
                  <div className={`rounded-2xl rounded-br-md px-4 py-2.5 text-sm break-words shadow-chunky ${m.handoff ? "bg-marigold text-marigold-foreground" : "bg-canopy text-canopy-foreground"}`}>
                    {m.content}
                  </div>
                  {(m.trace?.tools?.length || m.trace?.knowledge?.length || m.handoff) && (
                    <div className="flex flex-wrap justify-end gap-1">
                      {m.handoff && <span className="rounded-full bg-marigold/20 px-2 py-0.5 text-[10px] font-bold text-marigold-foreground dark:text-marigold">hand-off</span>}
                      {(m.trace?.knowledge ?? []).map((k) => (
                        <span key={k} className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">📚 {k}</span>
                      ))}
                      {(m.trace?.tools ?? []).map((t, j) => (
                        <span key={j} className="inline-flex items-center gap-1 rounded-full bg-canopy/10 px-2 py-0.5 text-[10px] font-semibold text-canopy">
                          <Wrench className="size-2.5" /> {t.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          )}''',
'''          {msgs.map((m, i) =>
            m.role === "customer" ? (
              // the person chatting sits on the right, the AI replies on the left
              <div key={i} className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-md border bg-card px-4 py-2.5 text-sm break-words shadow-chunky">{m.content}</div>
              </div>
            ) : (
              <div key={i} className="flex justify-start">
                <div className={`max-w-[85%] rounded-2xl rounded-bl-md px-4 py-2.5 text-sm break-words shadow-chunky ${m.handoff ? "bg-marigold text-marigold-foreground" : "bg-canopy text-canopy-foreground"}`}>
                  {m.content}
                </div>
              </div>
            )
          )}''')

rep(P, '''          {busy && (
            <div className="flex justify-end">
              <div className="flex items-center gap-2 rounded-2xl rounded-br-md bg-canopy/70 px-4 py-2.5 text-sm text-canopy-foreground">
                <Bot className="size-3.5 animate-pulse" /> thinking…
              </div>
            </div>
          )}''',
'''          {busy && (
            <div className="flex justify-start">
              <div className="flex items-center gap-2 rounded-2xl rounded-bl-md bg-canopy/70 px-4 py-2.5 text-sm text-canopy-foreground">
                <Bot className="size-3.5 animate-pulse" /> thinking…
              </div>
            </div>
          )}''')

rep(P, 'import { Bot, Loader2, Plus, RotateCcw, Save, Send, Sparkles, Trash2, Wrench } from "lucide-react";',
      'import { Bot, Loader2, Plus, RotateCcw, Save, Send, Sparkles, Trash2 } from "lucide-react";')

# ── inbox: drop the "why?" tag under agent replies ──
P = "src/components/views/inbox.tsx"
rep(P, '''          const mine = m.role === "agent" || m.role === "owner";
          const delivery = String(meta.delivery ?? "");
          const trace = (meta.trace as { knowledge?: string[]; tools?: { name: string; args: Record<string, unknown>; result: string }[]; model?: string; rounds?: number; latencyMs?: number } | undefined) ?? undefined;''',
'''          const mine = m.role === "agent" || m.role === "owner";
          const delivery = String(meta.delivery ?? "");''')
rep(P, '''                  {mine && delivery && <DeliveryTicks state={delivery} />}
                  {m.role === "agent" && trace && <WhyBadge trace={trace} handoff={Boolean(meta.handoff)} />}''',
'''                  {mine && delivery && <DeliveryTicks state={delivery} />}''')

s = open(P).read()
start = s.index("function WhyBadge({")
# find the end of the function: the closing of the component (heuristic: "\n}\n" after start)
end = s.index("\n}\n", start) + 3
s = s[:start] + s[end:]
open(P, "w").write(s)
print("ok  WhyBadge function removed")

# ── mini-shop: payment success page with countdown ──
P = "src/components/views/mini-shop.tsx"
rep(P, '  const [orderResult, setOrderResult] = useState<{ ref: string; total: number; message: string } | null>(null);',
      '  const [orderResult, setOrderResult] = useState<{ ref: string; total: number; message: string; paid?: boolean } | null>(null);')
rep(P, '''          setOrderResult({ ref: verifyRef.slice(-6).toUpperCase(), total: res.total ?? cartTotal, message: res.message });''',
'''          setOrderResult({ ref: verifyRef.slice(-6).toUpperCase(), total: res.total ?? cartTotal, message: res.message, paid: true });''')
rep(P, '  orderResult: { ref: string; total: number; message: string } | null;',
      '  orderResult: { ref: string; total: number; message: string; paid?: boolean } | null;')

rep(P, '''  }, [mode, verifyRef, shop.slug, setMode, setOrderResult, cartTotal]);''',
'''  }, [mode, verifyRef, shop.slug, setMode, setOrderResult, cartTotal]);

  // payment confirmed: clear the cart, then glide the customer back to the shop
  const [countdown, setCountdown] = useState<number | null>(null);
  useEffect(() => {
    if (mode !== "done" || !orderResult?.paid) return;
    clearCart();
    setCountdown(10);
    const t = window.setInterval(() => {
      setCountdown((c) => {
        if (c === null) {
          window.clearInterval(t);
          return null;
        }
        if (c <= 1) {
          window.clearInterval(t);
          setMode(null);
          return null;
        }
        return c - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [mode, orderResult, clearCart, setMode]);''')

rep(P, '''        {mode === "done" && orderResult ? (
          <>
            <SheetHeader className="px-0 pt-2 pb-2">
              <SheetTitle className="flex items-center gap-2 font-heading">
                <CheckCircle2 className="size-5 text-canopy" /> Order {orderResult.ref} placed
              </SheetTitle>
            </SheetHeader>
            <div className="space-y-3 text-sm">
              <p className="rounded-xl bg-secondary px-3 py-2.5 leading-relaxed text-secondary-foreground">{orderResult.message}</p>
              <div className="flex items-center justify-between border-t pt-3">
                <span className="text-muted-foreground">Order total</span>
                <span className="font-heading text-xl font-bold">{money(orderResult.total, shop.currency)}</span>
              </div>
              <Button className="w-full text-white" style={{ background: accent }} onClick={() => setMode(null)}>
                Keep browsing
              </Button>
            </div>
          </''',
'''        {mode === "done" && orderResult ? (
          <>
            <SheetHeader className="px-0 pt-2 pb-2">
              <SheetTitle className="flex items-center gap-2 font-heading">
                <CheckCircle2 className="size-5 text-canopy" /> Order #{orderResult.ref} {orderResult.paid ? "paid" : "placed"}
              </SheetTitle>
            </SheetHeader>
            <div className="space-y-4 text-sm">
              <div className="flex flex-col items-center gap-1.5 rounded-2xl border-2 bg-secondary/40 px-4 py-6 text-center">
                <CheckCircle2 className="size-10 text-canopy" />
                <p className="mt-1 font-heading text-lg font-bold">
                  {orderResult.paid ? "Thank you — your payment went through!" : "Your order is in."}
                </p>
                <p className="text-xs text-muted-foreground">
                  {orderResult.paid ? `${shop.name} has your order and it's on its way.` : "You'll pay when your order arrives."}
                </p>
                <p className="mt-2 font-heading text-2xl font-bold">{money(orderResult.total, shop.currency)}</p>
              </div>
              <p className="rounded-xl bg-secondary px-3 py-2.5 leading-relaxed text-secondary-foreground">{orderResult.message}</p>
              {orderResult.paid && countdown !== null && (
                <p className="text-center text-xs text-muted-foreground">Taking you back to the shop in {countdown}s…</p>
              )}
              <div className="flex gap-2">
                <Button
                  className="flex-1 text-white"
                  style={{ background: accent }}
                  onClick={() => {
                    clearCart();
                    setMode(null);
                  }}
                >
                  {orderResult.paid ? "Back to the shop" : "Keep browsing"}
                </Button>
                {orderResult.paid && countdown !== null && (
                  <Button variant="outline" className="bg-card" onClick={() => setCountdown(null)}>
                    Stay
                  </Button>
                )}
              </div>
            </div>
          </''')

if FAILS:
    print("\nFAILED anchors:")
    for x in FAILS:
        print(" -", x)
    sys.exit(1)
print("script B done")
