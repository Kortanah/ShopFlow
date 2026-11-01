"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Wordmark, BotMascot } from "@/components/brand";
import { useSession } from "@/components/session";
import { api, ApiError } from "@/lib/client";
import { navigate } from "@/lib/router";
import { toast } from "sonner";
import { Check, Loader2, Plus, Trash2 } from "lucide-react";

type Draft = { name: string; price: string; category: string };

export function OnboardingView() {
  const { user, shop, loading, refresh } = useSession();
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);

  // step 1
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [about, setAbout] = useState("");
  const [address, setAddress] = useState("");
  const [hours, setHours] = useState("");
  // step 2
  const [drafts, setDrafts] = useState<Draft[]>([{ name: "", price: "", category: "" }]);
  // step 3
  const [waNumber, setWaNumber] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!loading && !user) navigate("/auth");
  }, [loading, user]);

  useEffect(() => {
    if (shop) {
      if (shop.onboardingDone) navigate("/app");
      setName((n) => n || shop.name || "");
      setTagline((t) => t || shop.tagline || "");
      setWaNumber((w) => w || shop.whatsappNumber || "");
      setStep((s) => Math.max(s, shop.onboardingStep || 1));
    }
  }, [shop]);

  async function saveStep1(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/api/onboarding", { step: 1, business: { name, tagline, about, address, hours } });
      await refresh();
      setStep(2);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  async function saveStep2(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/api/onboarding", {
        step: 2,
        products: drafts
          .filter((d) => d.name.trim())
          .map((d) => ({ name: d.name, price: Number(d.price) || 0, category: d.category })),
      });
      await refresh();
      setStep(3);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  async function saveStep3(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/api/onboarding", { step: 3, whatsappNumber: waNumber });
      await refresh();
      setDone(true);
      toast.success("Your shop is live! 🎉");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="max-w-md text-center">
          <BotMascot size={150} mood="wave" className="mx-auto" />
          <h1 className="mt-4 font-heading text-3xl font-bold">{name || "Your shop"} is open! 🎉</h1>
          <p className="mt-2 text-muted-foreground">
            Your mini shop is published and the agent is on duty on WhatsApp. Let's look at your dashboard.
          </p>
          <Button size="lg" className="mt-6 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => navigate("/app")}>
            Go to dashboard
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-3xl items-center px-4">
          <button onClick={() => navigate("/")}>
            <Wordmark size={34} />
          </button>
          <span className="ml-auto text-sm text-muted-foreground">Step {step} of 3</span>
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 py-10">
        {/* Progress */}
        <div className="mb-8 flex items-center gap-2" aria-label="Onboarding progress">
          {[1, 2, 3].map((s) => (
            <div key={s} className={`h-2 flex-1 rounded-full ${s < step ? "bg-canopy" : s === step ? "bg-marigold" : "bg-muted"}`} />
          ))}
        </div>

        {step === 1 && (
          <form onSubmit={saveStep1} className="rounded-3xl border-2 bg-card p-6 shadow-chunky sm:p-8">
            <div className="flex items-start gap-4">
              <BotMascot size={72} mood="happy" className="hidden sm:block" />
              <div>
                <h1 className="font-heading text-2xl font-bold">Tell us about your business</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  This becomes your agent's brain — it will answer customers using exactly this info.
                </p>
              </div>
            </div>
            <div className="mt-6 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="ob-name">Shop name *</Label>
                <Input id="ob-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Marigold Market" required minLength={2} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ob-tag">Tagline</Label>
                <Input id="ob-tag" value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="Neighborhood goods, baked & brewed daily" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ob-about">About <span className="text-xs text-muted-foreground">(what you sell, what makes you special)</span></Label>
                <Textarea id="ob-about" value={about} onChange={(e) => setAbout(e.target.value)} rows={3} placeholder="A family-run corner market in the old town…" />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ob-addr">Address</Label>
                  <Input id="ob-addr" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="12 Marigold Lane, Old Town" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ob-hours">Opening hours</Label>
                  <Input id="ob-hours" value={hours} onChange={(e) => setHours(e.target.value)} placeholder="Mon–Sat 8:00–19:00" />
                </div>
              </div>
            </div>
            <Button type="submit" size="lg" className="mt-6 w-full bg-canopy text-canopy-foreground hover:bg-canopy/90" disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : "Continue to products"}
            </Button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={saveStep2} className="rounded-3xl border-2 bg-card p-6 shadow-chunky sm:p-8">
            <div className="flex items-start gap-4">
              <BotMascot size={72} mood="thinking" className="hidden sm:block" />
              <div>
                <h1 className="font-heading text-2xl font-bold">Add your first products</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Two or three is plenty to start — you can add more and upload photos later in the shop builder.
                </p>
              </div>
            </div>
            <div className="mt-6 space-y-3">
              {drafts.map((d, i) => (
                <div key={i} className="grid grid-cols-[1fr_92px_1fr_36px] items-end gap-2 rounded-2xl border bg-background p-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Product</Label>
                    <Input value={d.name} onChange={(e) => setDrafts((ds) => ds.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Sourdough loaf" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Price</Label>
                    <Input value={d.price} onChange={(e) => setDrafts((ds) => ds.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} inputMode="decimal" placeholder="6.50" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Category</Label>
                    <Input value={d.category} onChange={(e) => setDrafts((ds) => ds.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))} placeholder="Bakery" />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="mb-0.5"
                    aria-label={`Remove product ${i + 1}`}
                    onClick={() => setDrafts((ds) => (ds.length > 1 ? ds.filter((_, j) => j !== i) : ds))}
                    disabled={drafts.length === 1}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" className="w-full border-dashed" onClick={() => setDrafts((ds) => [...ds, { name: "", price: "", category: "" }])}>
                <Plus className="size-4" /> Add another product
              </Button>
            </div>
            <div className="mt-6 flex gap-3">
              <Button type="button" variant="outline" onClick={() => setStep(1)} className="bg-card">
                Back
              </Button>
              <Button type="submit" className="flex-1 bg-canopy text-canopy-foreground hover:bg-canopy/90" disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : "Continue to WhatsApp"}
              </Button>
            </div>
          </form>
        )}

        {step === 3 && (
          <form onSubmit={saveStep3} className="rounded-3xl border-2 bg-card p-6 shadow-chunky sm:p-8">
            <div className="flex items-start gap-4">
              <BotMascot size={72} mood="wave" className="hidden sm:block" />
              <div>
                <h1 className="font-heading text-2xl font-bold">Connect your WhatsApp Business number</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Enter the number customers already message. In this sandbox the connection is simulated — the whole
                  pipeline (webhook → agent → reply) runs for real against it.
                </p>
              </div>
            </div>
            <div className="mt-6 space-y-1.5">
              <Label htmlFor="ob-wa">WhatsApp Business number *</Label>
              <Input id="ob-wa" value={waNumber} onChange={(e) => setWaNumber(e.target.value)} placeholder="+1 555 0142" required minLength={6} />
              <p className="mt-2 rounded-xl bg-secondary px-4 py-3 text-xs leading-relaxed text-secondary-foreground">
                Production note: connecting a real number uses the Meta WhatsApp Business API — Meta approval can take a
                while, and first messages to new customers need approved templates (up to 48h). The webhook receiver,
                durable inbox and agent pipeline are already wired for it.
              </p>
            </div>
            <div className="mt-6 flex gap-3">
              <Button type="button" variant="outline" onClick={() => setStep(2)} className="bg-card">
                Back
              </Button>
              <Button type="submit" className="flex-1 bg-canopy text-canopy-foreground hover:bg-canopy/90" disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : (
                  <>
                    <Check className="size-4" /> Connect & open shop
                  </>
                )}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
