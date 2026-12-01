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

type Earnings = {
  currency: string;
  usePlatformPayments: boolean;
  payoutDetails: { bankName: string; accountNumber: string; accountName: string; mobileMoney: string; note: string } | null;
  totals: { salesGross: number; fees: number; paidOut: number; pending: number; available: number };
  entries: { id: string; type: string; amount: number; currency: string; note: string | null; createdAt: string }[];
  withdrawals: { id: string; amount: number; currency: string; status: string; adminNote: string | null; createdAt: string; processedAt: string | null }[];
};

/**
 * Wallet — the shop's money view when the platform collects payments on its
 * behalf: balance, the full ledger (sales, platform fees, payouts), withdrawal
 * requests and the payout details they are sent to.
 */
export function WalletView() {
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
      const d = res.payoutDetails;
      setBankName(d?.bankName ?? "");
      setAccountNumber(d?.accountNumber ?? "");
      setAccountName(d?.accountName ?? "");
      setMobileMoney(d?.mobileMoney ?? "");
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
      await api.post("/api/shop/withdrawals", { amount: Number(amount) || 0, bankName, accountNumber, accountName, mobileMoney });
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
  const d = data.payoutDetails;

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
              {t.pending > 0 && <span>Processing {money(t.pending, data.currency)}</span>}
              {t.paidOut > 0 && <span>Paid out {money(t.paidOut, data.currency)}</span>}
            </div>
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
                    <span className="block truncate font-semibold capitalize">{e.type}</span>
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

      {/* Payout destination */}
      <Card className="rounded-2xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="font-heading text-base">Where we send your withdrawals</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-2">
            <Input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Bank name (e.g. GCB Bank)" aria-label="Bank name" />
            <Input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="Account number" aria-label="Account number" />
            <Input value={accountName} onChange={(e) => setAccountName(e.target.value)} placeholder="Account name" aria-label="Account name" />
            <Input value={mobileMoney} onChange={(e) => setMobileMoney(e.target.value)} placeholder="Or mobile money number (e.g. MoMo)" aria-label="Mobile money number" />
          </div>
          <p className="text-xs text-muted-foreground">
            {d ? "Saved — these details are attached to every withdrawal request." : "Not saved yet — fill this in before requesting a withdrawal (you can also edit it in Payments)."}
          </p>
          <Button size="sm" className="gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={savePayout} disabled={!(accountNumber.length >= 4 || mobileMoney.length >= 6)}>
            Save payout details
          </Button>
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
            <div className="grid gap-2">
              <Input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Bank name (e.g. GCB Bank)" aria-label="Bank name" />
              <Input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="Account number" aria-label="Account number" />
              <Input value={accountName} onChange={(e) => setAccountName(e.target.value)} placeholder="Account name" aria-label="Account name" />
              <Input value={mobileMoney} onChange={(e) => setMobileMoney(e.target.value)} placeholder="Or mobile money number (e.g. MoMo)" aria-label="Mobile money number" />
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
    </div>
  );

  async function savePayout() {
    setBusy(true);
    try {
      await api.put("/api/shop/payout-details", { bankName, accountNumber, accountName, mobileMoney, note: "" });
      toast.success("Payout details saved — withdrawals will use them");
      await load();
    } catch {
      toast.error("Could not save");
    } finally {
      setBusy(false);
    }
  }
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
