"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { api, ApiError } from "@/lib/client";
import { navigate } from "@/lib/router";
import { toast } from "sonner";
import { CreditCard, KeyRound, Landmark, Loader2, PiggyBank, Trash2, Wallet } from "lucide-react";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/confirm-dialog";

/**
 * Payments — everything about HOW customers pay and how the shop gets its money:
 * platform-managed vs own Paystack keys, which payment methods are offered at
 * checkout (and to the AI agent), and where withdrawals are sent.
 */
export function PaymentsView() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold">Payments</h2>
        <p className="text-sm text-muted-foreground">How customers pay you, and how the money reaches your pocket.</p>
      </div>

      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2.5 font-heading text-base">
            <span className="grid size-9 place-items-center rounded-xl bg-canopy text-canopy-foreground"><CreditCard className="size-4" /></span>
            Who collects the money
          </CardTitle>
        </CardHeader>
        <PaymentsOption />
        <OwnPaystackCard />
      </Card>

      <PaymentMethodsCard />

      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2.5 font-heading text-base">
            <span className="grid size-9 place-items-center rounded-xl bg-secondary text-secondary-foreground"><PiggyBank className="size-4" /></span>
            Getting your money
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Withdrawals are requested from your <button className="font-bold text-canopy underline-offset-2 hover:underline" onClick={() => navigate("/app/wallet")}>Wallet</button>, and the money is
            sent to the payout details saved there.
          </p>
          <PayoutDetailsCard />
        </CardContent>
      </Card>
    </div>
  );
}

/** Platform-managed payments: let the platform's gateway collect on the shop's behalf, for a fee. */
function PaymentsOption() {
  const [state, setState] = useState<{ available: boolean; optedIn: boolean; providerLabel: string | null; feePercent: number | null; currency: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        setState(await api.get("/api/shop/payments-option"));
      } catch {
        setState({ available: false, optedIn: false, providerLabel: null, feePercent: null, currency: "USD" });
      }
    })();
  }, []);

  async function apply(next: boolean) {
    setBusy(true);
    try {
      setState(await api.put("/api/shop/payments-option", { optedIn: next }));
      toast.success(next ? "Platform payments switched on — the fee applies per transaction" : "Platform payments switched off");
      setConfirm(false);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not update");
    } finally {
      setBusy(false);
      setPending(false);
    }
  }

  if (!state) {
    return (
      <CardContent className="grid place-items-center py-6">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </CardContent>
    );
  }

  return (
    <CardContent className="space-y-3">
      {state.available ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background px-4 py-3">
          <div>
            <p className="text-sm font-bold">Use ShopFlow-managed payments</p>
            <p className="text-xs text-muted-foreground">
              {state.optedIn
                ? `On — ${state.providerLabel} collects for you, platform fee ${state.feePercent ?? 0}% per transaction.`
                : `Off — ${state.providerLabel} is available, platform fee ${state.feePercent ?? 0}% per transaction.`}
            </p>
          </div>
          <Switch
            checked={state.optedIn}
            onCheckedChange={(v) => {
              setPending(v);
              setConfirm(true);
            }}
            aria-label="Use platform payments"
          />
        </div>
      ) : (
        <div className="rounded-xl border bg-background px-4 py-3">
          <p className="text-sm font-bold">Platform payments</p>
          <p className="text-xs text-muted-foreground">Not available yet — the ShopFlow team has not activated a payment gateway. Check back soon.</p>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        When on, customer payments run through the platform&apos;s gateway ({state.currency}); money lands in your ShopFlow{" "}
        <button className="font-bold text-canopy underline-offset-2 hover:underline" onClick={() => navigate("/app/wallet")}>wallet</button> (minus the platform fee) and you can withdraw it any time.
      </p>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={pending ? "Switch on platform payments?" : "Switch off platform payments?"}
        description={
          pending
            ? `Customers will be able to pay through ${state.providerLabel ?? "the platform gateway"} and a ${state.feePercent ?? 0}% platform fee applies to each transaction.`
            : "Orders will no longer be collectable through the platform's gateway until you switch it back on."
        }
        confirmLabel={pending ? "Yes, switch on" : "Yes, switch off"}
        busy={busy}
        onConfirm={() => apply(Boolean(pending))}
      />
    </CardContent>
  );
}

/** "I have my own Paystack" — direct payments, money skips the platform entirely. */
function OwnPaystackCard() {
  const [state, setState] = useState<{ publicKey: string; secretMasked: string | null; hasKeys: boolean } | null>(null);
  const [publicKey, setPublicKey] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get<{ publicKey: string; secretMasked: string | null; hasKeys: boolean }>("/api/shop/paystack");
        setState(res);
        setPublicKey(res.publicKey ?? "");
      } catch {
        setState({ publicKey: "", secretMasked: null, hasKeys: false });
      }
    })();
  }, []);

  async function saveKeys() {
    setBusy(true);
    try {
      await api.post("/api/shop/paystack", { secretKey, publicKey });
      toast.success("Your Paystack keys are saved — customers can pay you directly");
      const res = await api.get<{ publicKey: string; secretMasked: string | null; hasKeys: boolean }>("/api/shop/paystack");
      setState(res);
      setSecretKey("");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not save the keys");
    } finally {
      setBusy(false);
    }
  }

  async function removeKeys() {
    setBusy(true);
    try {
      await api.del("/api/shop/paystack");
      toast.success("Your Paystack keys were removed");
      setState({ publicKey: "", secretMasked: null, hasKeys: false });
      setPublicKey("");
      setSecretKey("");
      setConfirm(false);
    } catch {
      toast.error("Could not remove the keys");
    } finally {
      setBusy(false);
    }
  }

  if (!state) return <div className="grid place-items-center py-4"><Loader2 className="size-4 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="mx-6 mb-6 rounded-xl border bg-background px-4 py-3.5">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound className="size-4 text-muted-foreground" />
          <p className="text-sm font-bold">Or use your own Paystack</p>
        </div>
        {state.hasKeys && <Badge className="rounded-full border-transparent bg-canopy text-canopy-foreground">connected</Badge>}
      </div>
      {state.hasKeys ? (
        <div className="space-y-2.5">
          <div className="rounded-lg border px-3 py-2 text-xs">
            <p><span className="font-bold">Public key:</span> <span className="font-mono">{state.publicKey || "—"}</span></p>
            <p className="mt-0.5"><span className="font-bold">Secret key:</span> <span className="font-mono">{state.secretMasked}</span></p>
          </div>
          <div className="grid gap-2">
            <Input value={publicKey} onChange={(e) => setPublicKey(e.target.value)} placeholder="pk_… (update public key)" className="h-10 font-mono text-xs" aria-label="Paystack public key" />
            <Input value={secretKey} onChange={(e) => setSecretKey(e.target.value)} placeholder="sk_… (paste a new secret key to replace)" className="h-10 font-mono text-xs" aria-label="Paystack secret key" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={saveKeys} disabled={busy || (!secretKey.startsWith("sk_") && !publicKey.startsWith("pk_"))}>
              Save keys
            </Button>
            <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirm(true)}>
              <Trash2 className="size-3.5" /> Disconnect
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <p className="text-xs text-muted-foreground">
            With your own keys, customers pay straight into <span className="font-bold">your Paystack account</span> — money never passes through ShopFlow, and there&apos;s no platform fee. We still record that each payment happened so your orders stay organised.
          </p>
          <div className="grid gap-2">
            <Input value={publicKey} onChange={(e) => setPublicKey(e.target.value)} placeholder="pk_test_… / pk_live_…" className="h-10 font-mono text-xs" aria-label="Paystack public key" />
            <Input value={secretKey} onChange={(e) => setSecretKey(e.target.value)} placeholder="sk_test_… / sk_live_…" className="h-10 font-mono text-xs" aria-label="Paystack secret key" />
          </div>
          <Button size="sm" className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={saveKeys} disabled={busy || !secretKey.startsWith("sk_") || !publicKey.startsWith("pk_")}>
            Connect my Paystack
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Disconnect your Paystack?"
        description="Customers will no longer be able to pay online with your own Paystack. Platform payments (if switched on) still work."
        confirmLabel="Disconnect"
        tone="destructive"
        busy={busy}
        onConfirm={removeKeys}
      />
    </div>
  );
}

/** Which payment methods the shop offers — shown at checkout and told to the AI agent. */
function PaymentMethodsCard() {
  const [state, setState] = useState<{ payOnDelivery: boolean; payOnline: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        setState(await api.get("/api/shop/payment-methods"));
      } catch {
        setState({ payOnDelivery: true, payOnline: true });
      }
    })();
  }, []);

  async function toggle(field: "payOnDelivery" | "payOnline", value: boolean) {
    if (!state) return;
    const prev = state;
    setState({ ...state, [field]: value });
    setBusy(true);
    try {
      setState(await api.put<typeof prev>("/api/shop/payment-methods", { ...state, [field]: value }));
      toast.success(
        field === "payOnDelivery"
          ? value
            ? "Payment on delivery is on"
            : "Payment on delivery is hidden from customers"
          : value
            ? "Online payment is on"
            : "Online payment is hidden from customers"
      );
    } catch {
      setState(prev);
      toast.error("Could not save");
    } finally {
      setBusy(false);
    }
  }

  if (!state) {
    return (
      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardContent className="grid place-items-center py-6">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="rounded-3xl border-2 shadow-chunky">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2.5 font-heading text-base">
          <span className="grid size-9 place-items-center rounded-xl bg-marigold/20 text-marigold-foreground dark:text-marigold"><Landmark className="size-4" /></span>
          Ways customers can pay
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-bold">Payment on delivery</p>
            <p className="text-xs text-muted-foreground">Customer pays cash when the order arrives.</p>
          </div>
          <Switch checked={state.payOnDelivery} onCheckedChange={(v) => toggle("payOnDelivery", v)} disabled={busy} aria-label="Toggle payment on delivery" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-bold">Online payment (card)</p>
            <p className="text-xs text-muted-foreground">Customer pays in the mini-shop checkout. Needs a gateway — platform payments or your own Paystack keys.</p>
          </div>
          <Switch checked={state.payOnline} onCheckedChange={(v) => toggle("payOnline", v)} disabled={busy} aria-label="Toggle online payment" />
        </div>
        <p className="text-xs text-muted-foreground">
          The AI agent is told about exactly these methods — when a customer asks how to pay, it offers only what is switched on here. The
          checkout buttons follow the same switches.
        </p>
      </CardContent>
    </Card>
  );
}

/** Payout instructions reused for every withdrawal request. */
function PayoutDetailsCard() {
  const [details, setDetails] = useState<{ bankName: string; accountNumber: string; accountName: string; mobileMoney: string; note: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get<{ payoutDetails: { bankName: string; accountNumber: string; accountName: string; mobileMoney: string; note: string } | null }>("/api/shop/payout-details");
        setDetails(res.payoutDetails ?? { bankName: "", accountNumber: "", accountName: "", mobileMoney: "", note: "" });
      } catch {
        setDetails({ bankName: "", accountNumber: "", accountName: "", mobileMoney: "", note: "" });
      }
    })();
  }, []);

  async function save() {
    if (!details) return;
    setBusy(true);
    try {
      const res = await api.put<{ payoutDetails: typeof details }>("/api/shop/payout-details", details);
      setDetails(res.payoutDetails);
      toast.success("Payout details saved — withdrawals will use them");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  if (!details) return <div className="grid place-items-center py-4"><Loader2 className="size-4 animate-spin text-muted-foreground" /></div>;

  const filled = details.accountNumber.length >= 4 || details.mobileMoney.length >= 6;

  return (
    <div className="rounded-xl border bg-background px-4 py-3.5">
      <div className="mb-2.5 flex items-center gap-2">
        <Wallet className="size-4 text-muted-foreground" />
        <p className="text-sm font-bold">Where we send your withdrawals</p>
        {filled && <Badge className="rounded-full border-transparent bg-canopy text-canopy-foreground">saved</Badge>}
      </div>
      <div className="grid gap-2">
        <Input value={details.bankName} onChange={(e) => setDetails({ ...details, bankName: e.target.value })} placeholder="Bank name" className="h-10" aria-label="Bank name" />
        <Input value={details.accountNumber} onChange={(e) => setDetails({ ...details, accountNumber: e.target.value })} placeholder="Account number" className="h-10" aria-label="Account number" />
        <Input value={details.accountName} onChange={(e) => setDetails({ ...details, accountName: e.target.value })} placeholder="Account name" className="h-10" aria-label="Account name" />
        <Input value={details.mobileMoney} onChange={(e) => setDetails({ ...details, mobileMoney: e.target.value })} placeholder="Or mobile money number" className="h-10" aria-label="Mobile money number" />
      </div>
      <Button size="sm" className="mt-2.5 gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={save} disabled={busy || !filled}>
        <PiggyBank className="size-3.5" /> Save payout details
      </Button>
    </div>
  );
}
