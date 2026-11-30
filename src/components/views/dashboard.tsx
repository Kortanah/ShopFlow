"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { BotMascot, EmptyOrders } from "@/components/brand";
import { useSession } from "@/components/session";
import { api, money, timeAgo } from "@/lib/client";
import { navigate } from "@/lib/router";
import { toast } from "sonner";
import { ArrowRight, Bot, Copy, ExternalLink, Inbox, Loader2, MessageSquare, Package, PiggyBank, Send, TriangleAlert, Wallet } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useCallback, useEffect, useState } from "react";
import type { DashboardData } from "@/components/views/app-shell";

export function DashboardView({ dash, refreshDash }: { dash: DashboardData | null; refreshDash: () => Promise<void> }) {
  const { user, shop, refresh: refreshSession } = useSession();

  async function toggleAgent(enabled: boolean) {
    try {
      await api.patch("/api/agent-profile", { enabled });
      toast.success(enabled ? "Agent is on duty 🤖" : "Agent paused");
      await refreshDash();
    } catch {
      toast.error("Could not update the agent");
    }
  }

  async function togglePublish(published: boolean) {
    try {
      await api.patch("/api/shop", { published });
      toast.success(published ? "Mini shop is live" : "Mini shop hidden");
      await refreshSession();
    } catch {
      toast.error("Could not update the shop");
    }
  }

  async function copyLink() {
    if (!shop) return;
    const url = `${window.location.origin}/s/${shop.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Shop link copied");
    } catch {
      toast.error(url);
    }
  }

  const stats = [
    { label: "Chats today", value: dash?.stats.chatsToday ?? 0, icon: MessageSquare, tint: "text-canopy bg-canopy/10" },
    { label: "Messages today", value: dash?.stats.messagesToday ?? 0, icon: Inbox, tint: "text-canopy bg-canopy/10" },
    { label: "Orders today", value: dash?.stats.ordersToday ?? 0, icon: Package, tint: "text-marigold-foreground dark:text-marigold bg-marigold/20" },
    { label: "Revenue today", value: money(dash?.stats.revenueToday ?? 0, shop?.currency), icon: Package, tint: "text-marigold-foreground dark:text-marigold bg-marigold/20", raw: true },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Greeting */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-heading text-2xl font-bold">Hey {user?.name?.split(" ")[0] ?? "there"} 👋</h2>
          <p className="text-sm text-muted-foreground">Here's what your shopkeeper bot did while you were away.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="gap-2 bg-card" onClick={() => navigate("/app/inbox")}>
            <Inbox className="size-4" /> Open inbox
          </Button>
          <Button className="gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => navigate("/app/agent")}>
            <Bot className="size-4" /> Tune the agent
          </Button>
        </div>
      </div>

      {/* Needs-you alert */}
      {(dash?.stats.needsYou ?? 0) > 0 && (
        <button
          onClick={() => navigate("/app/inbox")}
          className="flex w-full items-center gap-3 rounded-2xl border-2 border-marigold/60 bg-marigold/15 px-5 py-4 text-left shadow-chunky transition-colors hover:bg-marigold/25"
        >
          <TriangleAlert className="size-5 shrink-0 text-marigold-foreground" />
          <span className="flex-1 text-sm font-semibold text-marigold-foreground">
            {dash?.stats.needsYou} chat{dash?.stats.needsYou === 1 ? "" : "s"} need{dash?.stats.needsYou === 1 ? "s" : ""} you — the agent handed off.
          </span>
          <ArrowRight className="size-4 text-marigold-foreground" />
        </button>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="rounded-2xl border-2 shadow-chunky">
            <CardContent className="p-5">
              <div className={`mb-3 grid size-9 place-items-center rounded-lg ${s.tint}`}>
                <s.icon className="size-4.5" />
              </div>
              <p className="font-heading text-2xl font-bold">{s.value}</p>
              <p className="text-xs text-muted-foreground">{s.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Recent chats */}
        <Card className="min-w-0 rounded-2xl border-2 shadow-chunky lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="font-heading text-base">Latest conversations</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => navigate("/app/inbox")}>
              All chats <ArrowRight className="size-3.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {(dash?.recentChats ?? []).map((c) => (
              <button
                key={c.id}
                onClick={() => navigate("/app/inbox")}
                className="flex w-full items-center gap-3 rounded-xl border bg-background px-4 py-3 text-left transition-colors hover:bg-accent/50"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary font-heading text-sm font-bold text-secondary-foreground">
                  {c.customerName.slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    {c.channel === "telegram" ? <Send className="size-3 shrink-0 text-sky-600 dark:text-sky-400" aria-label="Telegram" /> : <MessageSquare className="size-3 shrink-0 text-canopy" aria-label="WhatsApp" />}
                    <span className="truncate text-sm font-semibold">{c.customerName}</span>
                    <StatusBadge status={c.status} />
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{c.lastMessage}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(c.lastMessageAt)}</span>
              </button>
            ))}
            {!(dash?.recentChats ?? []).length && (
              <div className="py-8 text-center">
                <BotMascot size={90} mood="sleepy" className="mx-auto opacity-80" />
                <p className="mt-2 text-sm text-muted-foreground">No customer chats yet — share your shop link!</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Agent, shop status + earnings */}
        <div className="min-w-0 space-y-6">
          <EarningsCard />

          <Card className="rounded-2xl border-2 shadow-chunky">
            <CardHeader className="pb-3">
              <CardTitle className="font-heading text-base">Agent status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <BotMascot size={44} mood={(dash?.stats.agentEnabled ?? false) ? "happy" : "sleepy"} />
                  <div>
                    <p className="text-sm font-semibold">{dash?.stats.agentEnabled ? "On duty" : "Paused"}</p>
                    <p className="text-xs text-muted-foreground">{dash?.stats.agentEnabled ? "Answering customers 24/7" : "Not replying right now"}</p>
                  </div>
                </div>
                <Switch checked={!!dash?.stats.agentEnabled} onCheckedChange={toggleAgent} aria-label="Toggle agent" />
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-2 shadow-chunky">
            <CardHeader className="pb-3">
              <CardTitle className="font-heading text-base">Your mini shop</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2.5">
                <span className="min-w-0 flex-1 truncate font-mono text-xs">/s/{shop?.slug}</span>
                <Button variant="ghost" size="icon" className="size-7" onClick={copyLink} aria-label="Copy shop link">
                  <Copy className="size-3.5" />
                </Button>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Public & live</span>
                <Switch checked={!!shop?.published} onCheckedChange={togglePublish} aria-label="Publish shop" />
              </div>
              <Button variant="outline" size="sm" className="w-full gap-2 bg-card" onClick={() => navigate(`/s/${shop?.slug}`)}>
                <ExternalLink className="size-3.5" /> Open mini shop
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Recent orders */}
      <Card className="rounded-2xl border-2 shadow-chunky">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="font-heading text-base">Latest orders</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => navigate("/app/orders")}>
            Order board <ArrowRight className="size-3.5" />
          </Button>
        </CardHeader>
        <CardContent>
          {(dash?.recentOrders ?? []).length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(dash?.recentOrders ?? []).map((o) => (
                <div key={o.id} className="rounded-xl border bg-background p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold">{o.customerName}</p>
                    <OrderBadge status={o.status} />
                  </div>
                  <p className="mt-1 font-heading text-lg font-bold">{money(o.total, shop?.currency)}</p>
                  <p className="text-xs text-muted-foreground">{timeAgo(o.createdAt)}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-6 text-center">
              <EmptyOrders className="mx-auto w-40" />
              <p className="mt-2 text-sm text-muted-foreground">No orders yet — the agent is ready when customers are.</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  if (status === "needs_owner")
    return <Badge className="rounded-full bg-marigold px-2 py-0.5 text-[11px] font-bold text-marigold-foreground">Needs you</Badge>;
  if (status === "owner")
    return <Badge variant="outline" className="rounded-full px-2 py-0.5 text-[11px]">You're replying</Badge>;
  return <Badge variant="outline" className="rounded-full bg-canopy/10 px-2 py-0.5 text-[11px] text-canopy border-transparent">Agent</Badge>;
}

type Earnings = {
  currency: string;
  usePlatformPayments: boolean;
  totals: { salesGross: number; fees: number; paidOut: number; pending: number; available: number };
  withdrawals: { id: string; amount: number; currency: string; status: string; adminNote: string | null; createdAt: string; processedAt: string | null }[];
};

/** The shop's money view — what Paystack collected on their behalf, and what they can withdraw. */
export function EarningsCard() {
  const { shop } = useSession();
  const [data, setData] = useState<Earnings | null>(null);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [mobileMoney, setMobileMoney] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await api.get<Earnings>("/api/shop/earnings");
      setData(res);
    } catch {
      setData(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function requestWithdrawal() {
    setBusy(true);
    try {
      await api.post("/api/shop/withdrawals", {
        amount: Number(amount) || 0,
        bankName,
        accountNumber,
        accountName,
        mobileMoney,
      });
      toast.success("Withdrawal requested — the ShopFlow team will process it shortly");
      setOpen(false);
      setConfirm(false);
      setAmount("");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not request the withdrawal");
    } finally {
      setBusy(false);
    }
  }

  // the card only makes sense once the shop takes platform payments
  if (!data || !data.usePlatformPayments) return null;

  const t = data.totals;

  return (
    <Card className="rounded-2xl border-2 shadow-chunky">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 font-heading text-base">
          <span className="grid size-9 place-items-center rounded-xl bg-canopy text-canopy-foreground">
            <Wallet className="size-4" />
          </span>
          Your earnings
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="rounded-xl border bg-background px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Available to withdraw</p>
          <p className="mt-1 font-heading text-2xl font-bold">{money(t.available, data.currency)}</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            <span>Sales {money(t.salesGross, data.currency)}</span>
            <span>Fees {money(t.fees, data.currency)}</span>
            {t.pending > 0 && <span>Pending {money(t.pending, data.currency)}</span>}
            {t.paidOut > 0 && <span>Paid out {money(t.paidOut, data.currency)}</span>}
          </div>
        </div>
        {data.withdrawals.slice(0, 3).map((w) => (
          <div key={w.id} className="flex items-center justify-between rounded-xl border bg-background px-3.5 py-2.5 text-sm">
            <span>
              Withdrawal · {money(w.amount, w.currency)}
              <span className="ml-2 text-xs text-muted-foreground">{timeAgo(w.createdAt)}</span>
            </span>
            <Badge className={`rounded-full border-transparent px-2 py-0.5 text-[11px] font-bold ${w.status === "paid" ? "bg-canopy text-canopy-foreground" : w.status === "rejected" ? "bg-destructive/15 text-destructive" : "bg-marigold text-marigold-foreground dark:bg-marigold/20 dark:text-marigold"}`}>
              {w.status === "pending" ? "Processing" : w.status === "paid" ? "Paid" : "Rejected"}
            </Badge>
          </div>
        ))}
        <Button className="w-full gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => setOpen(true)} disabled={t.available <= 0}>
          <PiggyBank className="size-4" /> Request withdrawal
        </Button>
        <p className="text-[11px] text-muted-foreground">
          Payments your customers make with the platform&apos;s Paystack pile up here — the platform fee is kept, the rest is yours to withdraw any time.
        </p>
      </CardContent>

      {/* Withdrawal request dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-3xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading">Request a withdrawal</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="space-y-1.5">
              <Label htmlFor="wd-amount">Amount ({data.currency})</Label>
              <Input id="wd-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={String(t.available)} className="h-11" />
              <p className="text-xs text-muted-foreground">Up to {money(t.available, data.currency)} right now.</p>
            </div>
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Where should the money go?</p>
            <div className="grid gap-2">
              <Input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Bank name (e.g. GCB Bank)" className="h-11" aria-label="Bank name" />
              <Input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="Account number" className="h-11" aria-label="Account number" />
              <Input value={accountName} onChange={(e) => setAccountName(e.target.value)} placeholder="Account name" className="h-11" aria-label="Account name" />
              <Input value={mobileMoney} onChange={(e) => setMobileMoney(e.target.value)} placeholder="Or mobile money number (e.g. MoMo)" className="h-11" aria-label="Mobile money number" />
            </div>
            <Button className="w-full bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => setConfirm(true)} disabled={busy || !amount || Number(amount) <= 0}>
              Request {amount ? money(Number(amount), data.currency) : "withdrawal"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Request ${amount ? money(Number(amount), data.currency) : "this withdrawal"}?`}
        description="The ShopFlow team reviews and sends the money to the account you entered. You'll see it as Processing until it's paid."
        confirmLabel="Yes, request it"
        busy={busy}
        onConfirm={requestWithdrawal}
      />
    </Card>
  );
}

export function OrderBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    new: { label: "Placed", cls: "bg-marigold text-marigold-foreground" },
    confirmed: { label: "Confirmed", cls: "bg-canopy text-canopy-foreground" },
    fulfilled: { label: "Fulfilled", cls: "bg-secondary text-secondary-foreground" },
    cancelled: { label: "Cancelled", cls: "bg-destructive/15 text-destructive" },
  };
  const s = map[status] ?? map.new;
  return <Badge className={`rounded-full px-2 py-0.5 text-[11px] font-bold border-transparent ${s.cls}`}>{s.label}</Badge>;
}
