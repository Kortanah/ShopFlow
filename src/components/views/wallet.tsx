"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/components/session";
import { api, money, timeAgo } from "@/lib/client";
import { navigate } from "@/lib/router";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, Loader2, PiggyBank, Wallet as WalletIcon } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PayoutMethodManager, payoutMethodLine, type PayoutMethod } from "@/components/payout-methods";

type Earnings = {
  currency: string;
  usePlatformPayments: boolean;
  payoutMethods: PayoutMethod[] | null;
  totals: { salesGross: number; fees: number; paidOut: number; pending: number; onHold: number; available: number };
  entries: { id: string; type: string; status?: string; amount: number; currency: string; note: string | null; createdAt: string }[];
  withdrawals: { id: string; amount: number; currency: string; status: string; adminNote: string | null; createdAt: string; processedAt: string | null }[];
};

/**
 * Wallet — the shop's money view when the platform collects payments on its
 * behalf: balance, the full ledger (sales, platform fees, payouts), withdrawal
 * requests and the saved payout methods (bank accounts + mobile money wallets)
 * they are sent to.
 */
export function WalletView() {
  const { shop } = useSession();
  const [data, setData] = useState<Earnings | null>(null);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("");
  const [methodId, setMethodId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get<Earnings>("/api/shop/earnings");
      setData(res);
      setMethodId((cur) => cur ?? res.payoutMethods?.find((m) => m.isDefault)?.id ?? res.payoutMethods?.[0]?.id ?? null);
    } catch {
      setData(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const methods = data?.payoutMethods ?? null;
  const setMethods = (m: PayoutMethod[]) => {
    setData((d) => (d ? { ...d, payoutMethods: m } : d));
    if (!m.find((x) => x.id === methodId)) setMethodId(m.find((x) => x.isDefault)?.id ?? m[0]?.id ?? null);
  };

  async function requestWithdrawal() {
    setBusy(true);
    try {
      await api.post("/api/shop/withdrawals", { amount: Number(amount) || 0, payoutMethodId: methodId });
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

  if (!data) {
    return <div className="grid h-64 place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  }

  // The wallet only holds platform-collected money — with own keys the money never passes through ShopFlow.
  if (!data.usePlatformPayments) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h2 className="font-heading text-2xl font-bold">Wallet</h2>
          <p className="text-sm text-muted-foreground">Your ShopFlow balance and payout history.</p>
        </div>
        <Card className="rounded-3xl border-2 shadow-chunky">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-canopy/10 text-canopy"><WalletIcon className="size-5" /></span>
            <p className="font-heading text-lg font-bold">Your wallet is waiting to be activated</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Switch on ShopFlow-managed payments and every customer payment lands here automatically (minus the platform fee), ready to withdraw. Using
              your own Paystack? Then money goes straight to your account and the wallet stays empty.
            </p>
            <Button className="mt-1 gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => navigate("/app/payments")}>
              Set up payments
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const t = data.totals;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold">Wallet</h2>
        <p className="text-sm text-muted-foreground">What the platform collected for {shop?.name ?? "your shop"}, minus fees and payouts.</p>
      </div>

      {/* Balance */}
      <Card className="rounded-2xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 font-heading text-base">
            <span className="grid size-9 place-items-center rounded-xl bg-canopy text-canopy-foreground">
              <WalletIcon className="size-4" />
            </span>
            Balance
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-xl border bg-background px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Available to withdraw</p>
            <p className="mt-1 font-heading text-3xl font-bold">{money(t.available, data.currency)}</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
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
            )}
          </div>
          <Button className="w-full gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => setOpen(true)} disabled={t.available <= 0}>
            <PiggyBank className="size-4" /> Request withdrawal
          </Button>
        </CardContent>
      </Card>

      {/* Withdrawals */}
      <Card className="rounded-2xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="font-heading text-base">Withdrawals</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.withdrawals.length ? (
            data.withdrawals.map((w) => (
              <div key={w.id} className="flex items-center justify-between rounded-xl border bg-background px-3.5 py-2.5 text-sm">
                <span>
                  {money(w.amount, w.currency)}
                  <span className="ml-2 text-xs text-muted-foreground">{timeAgo(w.createdAt)}</span>
                  {w.adminNote && <span className="block text-xs text-muted-foreground">Note: {w.adminNote}</span>}
                </span>
                <Badge className={`rounded-full border-transparent px-2 py-0.5 text-[11px] font-bold ${w.status === "paid" ? "bg-canopy text-canopy-foreground" : w.status === "rejected" ? "bg-destructive/15 text-destructive" : "bg-marigold text-marigold-foreground dark:bg-marigold/20 dark:text-marigold"}`}>
                  {w.status === "pending" ? "Processing" : w.status === "paid" ? "Paid" : "Rejected"}
                </Badge>
              </div>
            ))
          ) : (
            <p className="py-2 text-sm text-muted-foreground">No withdrawals yet.</p>
          )}
        </CardContent>
      </Card>

      {/* Ledger */}
      <Card className="rounded-2xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="font-heading text-base">Ledger</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.entries.length ? (
            data.entries.map((e) => {
              const incoming = e.amount > 0;
              return (
                <div key={e.id} className="flex items-center gap-3 rounded-xl border bg-background px-3.5 py-2.5 text-sm">
                  <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${incoming ? "bg-canopy/10 text-canopy" : "bg-destructive/10 text-destructive"}`}>
                    {incoming ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate font-semibold capitalize">{e.type}</span>
                      {e.status === "pending" && (
                        <Badge variant="outline" className="shrink-0 rounded-full border-transparent bg-marigold px-1.5 py-0 text-[9px] text-marigold-foreground">held</Badge>
                      )}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{e.note ?? "—"} · {timeAgo(e.createdAt)}</span>
                  </span>
                  <span className={`shrink-0 font-mono text-sm font-bold ${incoming ? "text-canopy" : "text-destructive"}`}>
                    {incoming ? "+" : ""}{money(e.amount, e.currency)}
                  </span>
                </div>
              );
            })
          ) : (
            <p className="py-2 text-sm text-muted-foreground">No transactions yet — they appear when customers pay through the platform.</p>
          )}
        </CardContent>
      </Card>

      {/* Saved payout methods — several bank accounts and/or mobile money wallets */}
      <Card className="rounded-2xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="font-heading text-base">Where we send your withdrawals</CardTitle>
        </CardHeader>
        <CardContent>
          <PayoutMethodManager methods={methods} onChange={setMethods} compact />
        </CardContent>
      </Card>

      {/* Withdrawal request dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-3xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading">Request a withdrawal</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="space-y-1.5">
              <Label htmlFor="wd-amount">Amount ({data.currency})</Label>
              <Input id="wd-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={String(t.available)} />
              <p className="text-xs text-muted-foreground">Up to {money(t.available, data.currency)} right now.</p>
            </div>
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Where should the money go?</p>
            {methods && methods.length ? (
              <div className="grid gap-1.5">
                {methods.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMethodId(m.id)}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      methodId === m.id ? "border-canopy bg-canopy/5" : "bg-background"
                    }`}
                    aria-pressed={methodId === m.id}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{m.holderName}</span>
                      <span className="block truncate text-xs text-muted-foreground">{payoutMethodLine(m)}</span>
                    </span>
                    {m.isDefault && <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">default</span>}
                  </button>
                ))}
                <p className="text-xs text-muted-foreground">Add more bank accounts or mobile money wallets any time — they live under your wallet.</p>
              </div>
            ) : (
              <p className="rounded-xl border bg-background px-3.5 py-2.5 text-xs text-muted-foreground">
                No payout method saved yet — add a bank account or mobile money wallet below, then request the withdrawal.
              </p>
            )}
            <Button
              className="w-full bg-canopy text-canopy-foreground hover:bg-canopy/90"
              onClick={() => setConfirm(true)}
              disabled={busy || !amount || Number(amount) <= 0 || !methodId}
            >
              Request {amount ? money(Number(amount), data.currency) : "withdrawal"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Request ${amount ? money(Number(amount), data.currency) : "this withdrawal"}?`}
        description={`The ShopFlow team reviews and sends the money to ${
          methods?.find((m) => m.id === methodId) ? payoutMethodLine(methods.find((m) => m.id === methodId)!) : "your saved payout method"
        }. You'll see it as Processing until it's paid.`}
        confirmLabel="Yes, request it"
        busy={busy}
        onConfirm={requestWithdrawal}
      />
    </div>
  );
}

/** Compact dashboard card — balance at a glance, links into the full wallet. */
export function WalletSummaryCard() {
  const [data, setData] = useState<Earnings | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setData(await api.get<Earnings>("/api/shop/earnings"));
      } catch {
        setData(null);
      }
    })();
  }, []);

  // the card only makes sense once the shop takes platform payments
  if (!data || !data.usePlatformPayments) return null;

  return (
    <Card className="rounded-2xl border-2 shadow-chunky">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 font-heading text-base">
          <span className="grid size-9 place-items-center rounded-xl bg-canopy text-canopy-foreground">
            <WalletIcon className="size-4" />
          </span>
          Wallet
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="rounded-xl border bg-background px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Available to withdraw</p>
          <p className="mt-1 font-heading text-2xl font-bold">{money(data.totals.available, data.currency)}</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            <span>Sales {money(data.totals.salesGross, data.currency)}</span>
            <span>Fees {money(data.totals.fees, data.currency)}</span>
          </div>
        </div>
        <Button variant="outline" className="w-full gap-2 bg-card" onClick={() => navigate("/app/wallet")}>
          Open wallet
        </Button>
      </CardContent>
    </Card>
  );
}
