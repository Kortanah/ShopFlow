"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { api, ApiError } from "@/lib/client";
import { navigate } from "@/lib/router";
import { toast } from "sonner";
import { ChevronDown, CreditCard, KeyRound, Landmark, Loader2, PiggyBank, Trash2, Wallet } from "lucide-react";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PayoutMethodManager, type PayoutMethod } from "@/components/payout-methods";

type GatewayField = { name: string; label: string; placeholder: string; secret?: boolean };
type GatewayRow = { provider: string; label: string; blurb: string; fields: GatewayField[]; connected: boolean; active: boolean; masked: Record<string, string | null> | null };

/**
 * Payments — everything about HOW customers pay and how the shop gets its money:
 * platform-managed vs the shop's own gateway keys (Paystack, Stripe,
 * Flutterwave…), which payment methods are offered at checkout (and to the AI
 * agent), and the saved payout methods withdrawals are sent to.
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
            sent to a payout method saved here — add as many bank accounts and mobile money wallets as you like, and pick one per withdrawal.
          </p>
          <GettingPaid />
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
        // description left · toggle right — the toggle never wraps under the text
        <div className="flex items-center justify-between gap-3 rounded-xl border bg-background px-4 py-3">
          <div className="min-w-0">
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

/**
 * "Ways customers can pay" — the two shop-level methods (delivery / online)
 * plus every gateway the shop can collect with. Each row is description on the
 * left and its toggle on the right, on one line, at every screen width.
 */
function PaymentMethodsCard() {
  const [state, setState] = useState<{ payOnDelivery: boolean; payOnline: boolean } | null>(null);
  const [gateways, setGateways] = useState<GatewayRow[] | null>(null);
  const [platformProvider, setPlatformProvider] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadGateways = useCallback(async () => {
    try {
      const res = await api.get<{ gateways: GatewayRow[] }>("/api/shop/gateways");
      setGateways(res.gateways);
    } catch {
      setGateways([]);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setState(await api.get("/api/shop/payment-methods"));
      } catch {
        setState({ payOnDelivery: true, payOnline: true });
      }
      await loadGateways();
      try {
        const opt = await api.get<{ available: boolean; optedIn: boolean; providerLabel: string | null }>("/api/shop/payments-option");
        if (opt.available && opt.optedIn) setPlatformProvider(opt.providerLabel);
      } catch {
        /* platform row shows its own state */
      }
    })();
  }, [loadGateways]);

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
        <div className="flex items-center justify-between gap-3 rounded-xl border bg-background px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-bold">Payment on delivery</p>
            <p className="text-xs text-muted-foreground">Customer pays cash when the order arrives.</p>
          </div>
          <Switch checked={state.payOnDelivery} onCheckedChange={(v) => toggle("payOnDelivery", v)} disabled={busy} aria-label="Toggle payment on delivery" />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl border bg-background px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-bold">Online payment</p>
            <p className="text-xs text-muted-foreground">Customer pays at checkout — needs a gateway below, or ShopFlow-managed payments.</p>
          </div>
          <Switch checked={state.payOnline} onCheckedChange={(v) => toggle("payOnline", v)} disabled={busy} aria-label="Toggle online payment" />
        </div>

        {/* the shop's own gateways — description left, toggle right, never wraps */}
        <div className="border-t pt-2">
          <p className="mb-2 px-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Payment gateways — collect with your own account</p>
          {gateways === null ? (
            <div className="grid place-items-center py-4"><Loader2 className="size-4 animate-spin text-muted-foreground" /></div>
          ) : (
            <div className="space-y-2">
              {gateways.map((g) => (
                <GatewayLine key={g.provider} gateway={g} platformLabel={platformProvider} onChanged={loadGateways} />
              ))}
            </div>
          )}
          <p className="mt-2.5 px-1 text-xs text-muted-foreground">
            Toggle a gateway on with your own keys and customers pay straight into your account — money never passes through ShopFlow, no platform fee.
            More gateways (PayPal, Razorpay, and others your country needs) are on the way.
          </p>
        </div>

        <p className="px-1 text-xs text-muted-foreground">
          The AI agent is told about exactly these methods — when a customer asks how to pay, it offers only what is switched on here. The
          checkout buttons follow the same switches.
        </p>
      </CardContent>
    </Card>
  );
}

/** One gateway row: name + blurb + connection status on the left, toggle on the right. */
function GatewayLine({ gateway: g, platformLabel, onChanged }: { gateway: GatewayRow; platformLabel: string | null; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [creds, setCreds] = useState<Record<string, string>>({});

  const on = g.connected && g.active;
  const viaPlatform = platformLabel === g.label;

  async function setActive(next: boolean) {
    setBusy(true);
    try {
      await api.post("/api/shop/gateways", { provider: g.provider, isActive: next });
      toast.success(next ? `${g.label} is on — customers can pay you directly` : `${g.label} is off`);
      onChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not update");
    } finally {
      setBusy(false);
      setConfirmOff(false);
    }
  }

  async function saveKeys() {
    setBusy(true);
    try {
      await api.post("/api/shop/gateways", { provider: g.provider, credentials: creds, isActive: true });
      toast.success(`${g.label} connected — customers can pay you directly`);
      setCreds({});
      setExpanded(false);
      onChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not save the keys");
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    try {
      await api.del(`/api/shop/gateways?provider=${encodeURIComponent(g.provider)}`);
      toast.success(`${g.label} disconnected`);
      setExpanded(false);
      setCreds({});
      setConfirmDisconnect(false);
      onChanged();
    } catch {
      toast.error("Could not disconnect");
    } finally {
      setBusy(false);
    }
  }

  function onToggle(v: boolean) {
    if (v && !g.connected) {
      setExpanded(true); // no keys yet — open the form instead of switching on
      return;
    }
    if (!v && g.connected) {
      setConfirmOff(true);
      return;
    }
    void setActive(v);
  }

  const statusText = viaPlatform ? "Collecting through ShopFlow (platform)" : g.connected ? "Connected — your own keys" : "Not connected";

  return (
    <div className="rounded-xl border bg-background px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-bold">
            {g.label}
            {viaPlatform && <Badge className="rounded-full border-transparent bg-canopy px-2 py-0 text-[10px] font-bold text-canopy-foreground">platform</Badge>}
            {g.connected && !viaPlatform && <Badge className="rounded-full border-transparent bg-canopy/15 px-2 py-0 text-[10px] font-bold text-canopy">connected</Badge>}
          </p>
          <p className="text-xs text-muted-foreground">{g.blurb}</p>
          {g.connected && !viaPlatform && g.masked && (
            <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
              {Object.entries(g.masked)
                .filter(([, v]) => v)
                .map(([k, v]) => `${k}: ${v}`)
                .join(" · ")}
            </p>
          )}
          {!g.connected && <p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">{statusText}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={expanded ? "Hide settings" : "Gateway settings"}
            onClick={() => setExpanded((x) => !x)}
          >
            <ChevronDown className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
          </button>
          <Switch checked={on} onCheckedChange={onToggle} disabled={busy} aria-label={`Toggle ${g.label}`} />
        </div>
      </div>

      {expanded && (
        <div className="mt-3 space-y-2.5 border-t pt-3">
          {g.connected && !viaPlatform ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirmDisconnect(true)} disabled={busy}>
                <Trash2 className="size-3.5" /> Disconnect {g.label}
              </Button>
            </div>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                Paste the keys from your {g.label} dashboard. They are stored encrypted and never shown in full again.
              </p>
              <div className="grid gap-2">
                {g.fields.map((f) => (
                  <Input
                    key={f.name}
                    value={creds[f.name] ?? ""}
                    onChange={(e) => setCreds({ ...creds, [f.name]: e.target.value })}
                    placeholder={f.placeholder}
                    className="h-10 font-mono text-xs"
                    aria-label={f.label}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={saveKeys} disabled={busy}>
                  <KeyRound className="size-3.5" /> Save &amp; switch on
                </Button>
                {g.connected && (
                  <Button size="sm" variant="ghost" onClick={() => void setActive(true)} disabled={busy}>
                    Just switch on
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmOff}
        onOpenChange={setConfirmOff}
        title={`Switch off ${g.label}?`}
        description="Customers will no longer be able to pay through it at checkout. Your keys stay saved — switch it back on any time."
        confirmLabel="Switch off"
        busy={busy}
        onConfirm={() => setActive(false)}
      />
      <ConfirmDialog
        open={confirmDisconnect}
        onOpenChange={setConfirmDisconnect}
        title={`Disconnect your ${g.label}?`}
        description="Your saved keys are removed and customers can no longer pay through this gateway. Platform payments (if switched on) still work."
        confirmLabel="Disconnect"
        tone="destructive"
        busy={busy}
        onConfirm={disconnect}
      />
    </div>
  );
}

/** The saved payout methods live here + on the Wallet page (same component). */
function GettingPaid() {
  const [methods, setMethods] = useState<PayoutMethod[] | null>(null);
  return <PayoutMethodManager methods={methods} onChange={setMethods} compact />;
}
