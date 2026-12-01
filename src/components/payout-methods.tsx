"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/client";
import { toast } from "sonner";
import { Banknote, Landmark, Loader2, Plus, Smartphone, Star, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/confirm-dialog";

export type PayoutMethod = {
  id: string;
  type: "bank" | "momo" | string;
  holderName: string;
  bankName: string | null;
  accountNumber: string | null;
  network: string | null;
  phoneNumber: string | null;
  isDefault: boolean;
};

/** One-line human summary: "GCB Bank · 1234567890 · Ama Mensah" or "MTN · 024 400 1234 · Ama Mensah". */
export function payoutMethodLine(m: PayoutMethod): string {
  if (m.type === "bank") return [m.bankName, m.accountNumber, m.holderName].filter(Boolean).join(" · ");
  return [m.network || "Mobile Money", m.phoneNumber, m.holderName].filter(Boolean).join(" · ");
}

/**
 * PayoutMethodManager — the shop's saved withdrawal destinations, grouped into
 * BANK and MOBILE MONEY. There can be any number of each; one is the default
 * the withdrawal dialog preselects. Used on both the Wallet and Payments pages.
 */
export function PayoutMethodManager({ methods, onChange, compact }: { methods: PayoutMethod[] | null; onChange?: (m: PayoutMethod[]) => void; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<"bank" | "momo" | null>(null);
  const [removing, setRemoving] = useState<PayoutMethod | null>(null);

  // add-dialog form state
  const [holderName, setHolderName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [network, setNetwork] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");

  const resetForm = () => {
    setHolderName("");
    setBankName("");
    setAccountNumber("");
    setNetwork("");
    setPhoneNumber("");
  };

  const reload = useCallback(async () => {
    try {
      const res = await api.get<{ methods: PayoutMethod[] }>("/api/shop/payout-methods");
      onChange?.(res.methods);
    } catch {
      /* the page around us handles errors */
    }
  }, [onChange]);

  useEffect(() => {
    if (methods === null) void reload();
  }, [methods, reload]);

  async function saveMethod() {
    if (!adding) return;
    setBusy(true);
    try {
      const res = await api.post<{ methods: PayoutMethod[] }>("/api/shop/payout-methods", {
        type: adding,
        holderName: holderName.trim(),
        bankName: bankName.trim(),
        accountNumber: accountNumber.trim(),
        network: network.trim(),
        phoneNumber: phoneNumber.trim(),
      });
      onChange?.(res.methods);
      toast.success(adding === "bank" ? "Bank account saved" : "Mobile money wallet saved");
      setAdding(null);
      resetForm();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  async function removeMethod(m: PayoutMethod) {
    setBusy(true);
    try {
      const res = await api.del<{ methods: PayoutMethod[] }>(`/api/shop/payout-methods?id=${encodeURIComponent(m.id)}`);
      onChange?.(res.methods);
      toast.success("Payout method removed");
      setRemoving(null);
    } catch {
      toast.error("Could not remove it");
    } finally {
      setBusy(false);
    }
  }

  async function makeDefault(m: PayoutMethod) {
    setBusy(true);
    try {
      const res = await api.post<{ methods: PayoutMethod[] }>("/api/shop/payout-methods", { ...m, isDefault: true });
      onChange?.(res.methods);
      toast.success("This is now your default payout method");
    } catch {
      toast.error("Could not update");
    } finally {
      setBusy(false);
    }
  }

  if (methods === null) {
    return (
      <div className="grid place-items-center py-6">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const banks = methods.filter((m) => m.type === "bank");
  const momos = methods.filter((m) => m.type === "momo");

  const group = (title: string, icon: React.ComponentType<{ className?: string }>, items: PayoutMethod[], emptyHint: string) => {
    const Icon = icon;
    return (
      <div className="rounded-xl border bg-background px-4 py-3.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Icon className="size-4 text-muted-foreground" />
            <p className="text-sm font-bold">{title}</p>
            {items.length > 0 && <Badge variant="outline" className="rounded-full px-2 py-0 text-[10px] font-bold">{items.length}</Badge>}
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 rounded-full px-2.5 text-xs text-canopy hover:text-canopy"
            onClick={() => setAdding(title.startsWith("Bank") ? "bank" : "momo")}
          >
            <Plus className="size-3.5" /> Add
          </Button>
        </div>
        {items.length ? (
          <div className="space-y-1.5">
            {items.map((m) => (
              <div key={m.id} className="flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <span className="truncate">{m.holderName}</span>
                    {m.isDefault && <Badge className="rounded-full border-transparent bg-canopy px-1.5 py-0 text-[10px] font-bold text-canopy-foreground">default</Badge>}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{payoutMethodLine(m)}</span>
                </span>
                {!m.isDefault && (
                  <button className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Make default" onClick={() => makeDefault(m)}>
                    <Star className="size-3.5" />
                  </button>
                )}
                <button className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label="Remove" onClick={() => setRemoving(m)}>
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">{emptyHint}</p>
        )}
      </div>
    );
  };

  return (
    <div className={compact ? "space-y-2.5" : "space-y-3"}>
      {group("Bank accounts", Landmark, banks, "No bank account saved yet — add one so we know where to send your money.")}
      {group("Mobile money", Smartphone, momos, "No mobile money wallet saved yet — add one (MTN MoMo, Telecel Cash, AirtelTigo…) to receive money there.")}

      {/* add-method dialog */}
      <Dialog open={adding !== null} onOpenChange={(o) => !o && setAdding(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-3xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading">{adding === "bank" ? "Add a bank account" : "Add mobile money"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            {adding === "bank" ? (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="pm-bank">Bank name</Label>
                  <Input id="pm-bank" value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="e.g. GCB Bank, Ecobank…" aria-label="Bank name" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pm-accno">Account number</Label>
                  <Input id="pm-accno" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="The bank ID for this account" aria-label="Account number" inputMode="numeric" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pm-holder">Account name</Label>
                  <Input id="pm-holder" value={holderName} onChange={(e) => setHolderName(e.target.value)} placeholder="Your name as the bank knows it" aria-label="Account name" />
                </div>
                <p className="text-xs text-muted-foreground">Money moves with the name on the account — it must match what the bank has on record.</p>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="pm-network">Mobile network</Label>
                  <Input id="pm-network" value={network} onChange={(e) => setNetwork(e.target.value)} placeholder="e.g. MTN, Telecel, AirtelTigo…" aria-label="Mobile network" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pm-phone">MoMo number</Label>
                  <Input id="pm-phone" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} placeholder="e.g. 024 400 1234" aria-label="Mobile money number" inputMode="tel" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pm-momo-name">Wallet name</Label>
                  <Input id="pm-momo-name" value={holderName} onChange={(e) => setHolderName(e.target.value)} placeholder="The name the wallet is registered to" aria-label="Wallet name" />
                </div>
                <p className="text-xs text-muted-foreground">Mobile money moves with the name the wallet is registered to — it must match the network&apos;s records.</p>
              </>
            )}
            <Button className="w-full bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={saveMethod} disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Banknote className="size-4" />}
              Save {adding === "bank" ? "bank account" : "wallet"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove ${removing?.type === "bank" ? "bank account" : "mobile money wallet"}?`}
        description={removing ? `${payoutMethodLine(removing)} will no longer be offered as a withdrawal destination.` : ""}
        confirmLabel="Remove it"
        tone="destructive"
        busy={busy}
        onConfirm={() => {
          if (removing) void removeMethod(removing);
        }}
      />
    </div>
  );
}
