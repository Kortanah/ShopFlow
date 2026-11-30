"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { useSession } from "@/components/session";
import { api, ApiError } from "@/lib/client";
import { navigate } from "@/lib/router";
import { toast } from "sonner";
import { CreditCard, Loader2, LogOut, ShieldCheck, UserRound, Users } from "lucide-react";
import { BotMascot } from "@/components/brand";
import { ConfirmDialog } from "@/components/confirm-dialog";

type Member = { id: string; role: string; user: { name: string | null; email: string } };

export function SettingsView() {
  const { user, shop } = useSession();
  const [members, setMembers] = useState<Member[]>([]);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get<{ shop: { members: Member[] } | null }>("/api/shop");
        setMembers(res.shop?.members ?? []);
      } catch {
        /* ignore */
      }
    })();
  }, []);

  async function signOut() {
    await api.post("/api/auth/logout");
    navigate("/");
    toast.success("Signed out — see you soon!");
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold">Settings</h2>
        <p className="text-sm text-muted-foreground">Account, team and plan.</p>
      </div>

      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2.5 font-heading text-base">
            <span className="grid size-9 place-items-center rounded-xl bg-canopy text-canopy-foreground"><UserRound className="size-4" /></span>
            Account
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-background px-4 py-3">
            <div>
              <p className="text-sm font-bold">{user?.name}</p>
              <p className="text-xs text-muted-foreground">{user?.email}</p>
            </div>
            <Badge variant="outline" className="rounded-full">{user?.provider === "google-demo" ? "Google (demo)" : "Email"}</Badge>
          </div>
          <div className="flex items-center justify-between rounded-xl border bg-background px-4 py-3">
            <div>
              <p className="text-sm font-bold">{shop?.name}</p>
              <p className="text-xs text-muted-foreground">/s/{shop?.slug}</p>
            </div>
            <Badge variant="outline" className="rounded-full">Owner</Badge>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2.5 font-heading text-base">
            <span className="grid size-9 place-items-center rounded-xl bg-secondary text-secondary-foreground"><Users className="size-4" /></span>
            Team
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {members.map((m) => (
            <div key={m.id} className="flex items-center justify-between rounded-xl border bg-background px-4 py-3">
              <div>
                <p className="text-sm font-bold">{m.user.name ?? m.user.email}</p>
                <p className="text-xs text-muted-foreground">{m.user.email}</p>
              </div>
              <Badge variant="outline" className="rounded-full capitalize">{m.role}</Badge>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Staff accounts and shared inboxes arrive with the team plan.</p>
        </CardContent>
      </Card>

      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2.5 font-heading text-base">
            <span className="grid size-9 place-items-center rounded-xl bg-canopy text-canopy-foreground"><CreditCard className="size-4" /></span>
            Payments
          </CardTitle>
        </CardHeader>
        <PaymentsOption />
      </Card>

      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2.5 font-heading text-base">
            <span className="grid size-9 place-items-center rounded-xl bg-marigold/20 text-marigold-foreground"><CreditCard className="size-4" /></span>
            Plan
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-heading text-lg font-bold">Free plan</p>
            <p className="text-xs text-muted-foreground">Everything unlocked while we build together — pricing comes later.</p>
          </div>
          <Button variant="outline" className="bg-card" disabled>
            Upgrade (coming soon)
          </Button>
        </CardContent>
      </Card>

      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <ShieldCheck className="size-4 text-canopy" />
            Per-shop data isolation is enforced server-side for every query.
          </p>
          <Button variant="outline" className="gap-2 bg-card" onClick={signOut}>
            <LogOut className="size-4" /> Sign out
          </Button>
        </CardContent>
      </Card>

      <div className="flex justify-center pb-4">
        <BotMascot size={90} mood="happy" />
      </div>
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
        When on, customer payments run through the platform's gateway ({state.currency}); funds are collected on your behalf and the stated platform fee applies to each transaction.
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
