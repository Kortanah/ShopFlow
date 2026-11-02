"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { BackButton } from "@/components/ui/back-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Wordmark, BotMascot } from "@/components/brand";
import { useSession } from "@/components/session";
import { api, ApiError } from "@/lib/client";
import { navigate } from "@/lib/router";
import { slugifySubdomain } from "@/lib/channels";
import { CountrySelect } from "@/components/ui/country-select";
import { CurrencySelect } from "@/components/ui/currency-select";
import { PhoneInput } from "@/components/ui/phone-input";
import { CategorySelect } from "@/components/ui/category-select";
import { currencyForCountry } from "@/lib/locale";
import { toast } from "sonner";
import { Banknote, Check, Globe, ImagePlus, Loader2, Lock, Phone, Plus, Send, Trash2, X } from "lucide-react";

type Draft = { name: string; price: string; category: string };
type SubCheck = { slug: string; available: boolean; reason: string | null; suggestions: string[] } | null;

/** Downscale an image file to a ≤512px PNG data URL so uploads stay small. */
async function fileToPngDataUrl(file: File, max = 512): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, w, h);
  return canvas.toDataURL("image/png");
}

export function OnboardingView() {
  const { user, shop, loading, refresh } = useSession();
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  // The subdomain is permanent: as soon as the shop exists, no one but a
  // platform admin can change it — the field becomes read-only.
  const subLocked = Boolean(shop?.slug);

  // step 1
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [about, setAbout] = useState("");
  const [address, setAddress] = useState("");
  const [hours, setHours] = useState("");
  const [subdomain, setSubdomain] = useState("");
  const [subCheck, setSubCheck] = useState<SubCheck>(null);
  const [checking, setChecking] = useState(false);
  const [logoData, setLogoData] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  // business country + currency (step 1) — country drives the phone dial code in step 3
  const [country, setCountry] = useState("");
  const [currency, setCurrency] = useState("");
  const [currencyTouched, setCurrencyTouched] = useState(false);
  // step 2
  const [drafts, setDrafts] = useState<Draft[]>([{ name: "", price: "", category: "" }]);
  // step 3
  const [waNumber, setWaNumber] = useState("");
  const [tgToken, setTgToken] = useState("");
  const [tgUsername, setTgUsername] = useState("");
  const [channelError, setChannelError] = useState("");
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
      setSubdomain((s) => s || shop.slug || "");
      setCountry((c) => c || shop.country || "");
      setCurrency((cur) => cur || shop.currency || "USD");
      setStep((s) => Math.max(s, shop.onboardingStep || 1));
    }
  }, [shop]);

  // Live subdomain availability check (debounced) — only while the address is
  // still being picked; a locked subdomain is never re-checked.
  useEffect(() => {
    if (subLocked) {
      setSubCheck(null);
      return;
    }
    const slug = slugifySubdomain(subdomain);
    if (!slug || slug.length < 3) {
      setSubCheck(null);
      return;
    }
    setChecking(true);
    const t = setTimeout(() => {
      api
        .get<NonNullable<SubCheck>>(`/api/public/subdomain?slug=${encodeURIComponent(slug)}`)
        .then(setSubCheck)
        .catch(() => setSubCheck(null))
        .finally(() => setChecking(false));
    }, 350);
    return () => clearTimeout(t);
  }, [subdomain, subLocked]);

  async function pickLogo(file: File | undefined) {
    if (!file) return;
    try {
      const dataUrl = await fileToPngDataUrl(file);
      setLogoData(dataUrl);
      toast.success("Logo ready — it will brand your mini shop and its app icon");
    } catch {
      toast.error("Could not read that image — try a PNG or JPG");
    }
  }

  async function saveStep1(e: React.FormEvent) {
    e.preventDefault();
    // A locked subdomain is simply not sent, so no availability check is needed.
    if (!subLocked && subCheck && !subCheck.available) {
      toast.error(subCheck.reason ?? "That name is taken — pick another");
      return;
    }
    setBusy(true);
    try {
      await api.post("/api/onboarding", {
        step: 1,
        ...(subLocked ? {} : { subdomain: slugifySubdomain(subdomain) }),
        business: { name, tagline, about, address, hours },
        ...(country ? { country } : {}),
        ...(currency ? { currency } : {}),
      });
      await refresh();
      // upload the logo once the shop exists (new accounts included)
      if (logoData) {
        try {
          await api.post("/api/shop/logo", { dataUrl: logoData });
          await refresh();
        } catch {
          toast.error("Logo could not be saved — you can upload it later in the shop builder");
        }
      }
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
    setChannelError("");
    const number = waNumber.trim();
    const token = tgToken.trim();
    const username = tgUsername.trim();
    // client-side validation — the API re-checks everything (incl. the real Telegram handshake)
    if (number && (number.replace(/[^0-9]/g, "").length < 8 || number.replace(/[^0-9]/g, "").length > 15)) {
      setChannelError("The WhatsApp number should be in international format, e.g. +1 555 014 2266 — or leave it empty for now.");
      return;
    }
    if ((token || username) && (!token || !username)) {
      setChannelError("Telegram needs both the bot username and its token — fill in both, or leave both empty.");
      return;
    }
    setBusy(true);
    try {
      await api.post("/api/onboarding", {
        step: 3,
        whatsappNumber: number,
        telegramBotToken: token || undefined,
        telegramBotUsername: username || undefined,
      });
      await refresh();
      setDone(true);
      toast.success("Your shop is live! 🎉");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Could not save";
      setChannelError(msg);
      toast.error(msg);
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
            Your mini shop is live at <span className="font-bold text-foreground">{slugifySubdomain(subdomain)}.shopflow.app</span>
            {waNumber.trim() || tgToken.trim()
              ? ` — the agent is on duty on ${[waNumber.trim() ? "WhatsApp" : "", tgToken.trim() ? "Telegram" : ""].filter(Boolean).join(" and ")}.`
              : " — connect WhatsApp or Telegram under Integrations whenever you're ready, the agent is standing by."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button size="lg" className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => navigate("/app")}>
              Go to dashboard
            </Button>
            <Button size="lg" variant="outline" className="bg-card" onClick={() => navigate(`/s/${slugifySubdomain(subdomain)}`)}>
              View mini shop
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const subState = (() => {
    const slug = slugifySubdomain(subdomain);
    if (!slug) return { ok: null as boolean | null, msg: "Your shop's web address — pick it like a domain name." };
    if (slug.length < 3) return { ok: false, msg: "At least 3 characters." };
    if (checking) return { ok: null, msg: "Checking availability…" };
    if (!subCheck) return { ok: null, msg: "Checking availability…" };
    if (subCheck.available) return { ok: true, msg: `${slug}.shopflow.app is available 🎉` };
    return { ok: false, msg: subCheck.reason ?? "That name is taken — choose another." };
  })();

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-4">
          <BackButton to="/auth" label="Back to sign in" />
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
              {/* Logo upload */}
              <div className="flex items-center gap-4 rounded-2xl border bg-background p-3">
                <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl border-2 border-dashed bg-card">
                  {logoData ? (
                     
                    <img src={logoData} alt="Shop logo preview" className="size-full object-cover" />
                  ) : shop?.logoUrl ? (
                     
                    <img src={shop.logoUrl} alt="Current shop logo" className="size-full object-cover" />
                  ) : (
                    <ImagePlus className="size-6 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">Shop logo (optional)</p>
                  <p className="text-xs text-muted-foreground">Used on your mini shop header and as its app icon. Square works best.</p>
                </div>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  aria-label="Upload shop logo"
                  onChange={(e) => pickLogo(e.target.files?.[0])}
                />
                {logoData && (
                  <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Remove logo" onClick={() => setLogoData(null)}>
                    <X className="size-4" />
                  </Button>
                )}
                <Button type="button" variant="outline" size="sm" className="bg-card" onClick={() => logoInputRef.current?.click()}>
                  {logoData ? "Change" : "Upload"}
                </Button>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ob-name">Shop name *</Label>
                <Input id="ob-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Marigold Market" required minLength={2} />
              </div>

              {/* Subdomain picker — locked forever once the shop exists */}
              <div className="space-y-1.5">
                <Label htmlFor="ob-sub" className="flex items-center gap-1.5">
                  <Globe className="size-3.5" /> Web address (subdomain){subLocked ? "" : " *"}
                </Label>
                {subLocked ? (
                  <div className="flex items-center gap-2">
                    <div className="flex flex-1 items-center gap-2 rounded-xl border-2 bg-muted/50 px-3 py-2.5">
                      <Lock className="size-4 shrink-0 text-muted-foreground" />
                      <span className="truncate font-mono text-sm">{subdomain}</span>
                    </div>
                    <span className="shrink-0 rounded-xl bg-muted px-3 py-2.5 font-mono text-sm text-muted-foreground">.shopflow.app</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Input
                        id="ob-sub"
                        value={subdomain}
                        onChange={(e) => setSubdomain(slugifySubdomain(e.target.value))}
                        placeholder="marigold-market"
                        className="pr-2 font-mono"
                        required
                        aria-describedby="ob-sub-help"
                      />
                      {checking && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
                    </div>
                    <span className="shrink-0 rounded-xl bg-muted px-3 py-2.5 font-mono text-sm text-muted-foreground">.shopflow.app</span>
                  </div>
                )}
                <p id="ob-sub-help" className={`flex items-center gap-1.5 text-xs ${subLocked ? "text-muted-foreground" : subState.ok === true ? "text-canopy" : subState.ok === false ? "text-destructive" : "text-muted-foreground"}`}>
                  {subLocked ? (
                    <>
                      <Lock className="size-3.5" /> Locked — your web address is permanent. Only a ShopFlow platform admin can change it.
                    </>
                  ) : (
                    <>
                      {subState.ok === true && <Check className="size-3.5" />}
                      {subState.ok === false && <X className="size-3.5" />}
                      {subState.msg}
                    </>
                  )}
                </p>
                {!subLocked && subCheck && !subCheck.available && subCheck.suggestions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Free right now:</span>
                    {subCheck.suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSubdomain(s)}
                        className="rounded-full border bg-card px-2.5 py-1 font-mono text-xs font-semibold text-canopy transition-colors hover:bg-canopy/10"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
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

              {/* Country + currency — where you are, and what you get paid in */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ob-country" className="flex items-center gap-1.5">
                    <Globe className="size-3.5" /> Country
                  </Label>
                  <CountrySelect
                    id="ob-country"
                    value={country || null}
                    placeholder="Where is your business?"
                    onChange={(iso) => {
                      setCountry(iso);
                      // suggest the local currency until the owner picks their own
                      if (!currencyTouched) setCurrency(currencyForCountry(iso));
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ob-currency" className="flex items-center gap-1.5">
                    <Banknote className="size-3.5" /> Currency
                  </Label>
                  <CurrencySelect
                    id="ob-currency"
                    value={currency || "USD"}
                    onChange={(code) => {
                      setCurrencyTouched(true);
                      setCurrency(code);
                    }}
                  />
                  <p className="text-xs text-muted-foreground">All prices on your mini shop, orders and agent replies use this currency.</p>
                </div>
              </div>
            </div>
            <Button type="submit" size="lg" className="mt-6 w-full bg-canopy text-canopy-foreground hover:bg-canopy/90" disabled={busy || subState.ok === false}>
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
                <div key={i} className="grid grid-cols-[1fr_1fr_36px] items-end gap-2 rounded-2xl border bg-background p-3 sm:grid-cols-[1fr_92px_1fr_36px]">
                  <div className="col-span-3 space-y-1 sm:col-span-1">
                    <Label className="text-xs">Product</Label>
                    <Input value={d.name} onChange={(e) => setDrafts((ds) => ds.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Sourdough loaf" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Price</Label>
                    <Input value={d.price} onChange={(e) => setDrafts((ds) => ds.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} inputMode="decimal" placeholder="6.50" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Category</Label>
                    <CategorySelect value={d.category} onChange={(category) => setDrafts((ds) => ds.map((x, j) => (j === i ? { ...x, category } : x)))} />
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
                {busy ? <Loader2 className="size-4 animate-spin" /> : "Continue to channels"}
              </Button>
            </div>
          </form>
        )}

        {step === 3 && (
          <form onSubmit={saveStep3} className="rounded-3xl border-2 bg-card p-6 shadow-chunky sm:p-8">
            <div className="flex items-start gap-4">
              <BotMascot size={72} mood="wave" className="hidden sm:block" />
              <div>
                <h1 className="font-heading text-2xl font-bold">Connect your channels</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Both are optional — connect one, both, or skip and do it later under Integrations.
                </p>
              </div>
            </div>
            <div className="mt-6 space-y-1.5">
              <Label htmlFor="ob-wa" className="flex items-center gap-1.5">
                <Phone className="size-3.5" /> WhatsApp Business number <span className="text-xs font-normal text-muted-foreground">(optional)</span>
              </Label>
              <PhoneInput value={waNumber} onChange={setWaNumber} defaultCountry={shop?.country} id="ob-wa" />
              <p className="mt-2 rounded-xl bg-secondary px-4 py-3 text-xs leading-relaxed text-secondary-foreground">
                Pick the country first, then type the number without the dial code — it's added for you. Customers get an "Order on WhatsApp"
                button on your mini shop. For a fully automated Meta Cloud API connection (real messages in and out), use the guided setup
                under Integrations after sign-up.
              </p>
            </div>
            <div className="mt-5 space-y-1.5 rounded-2xl border bg-background p-4">
              <Label htmlFor="ob-tg" className="flex items-center gap-1.5">
                <Send className="size-3.5" /> Telegram bot <span className="text-xs font-normal text-muted-foreground">(optional)</span>
              </Label>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input id="ob-tg" value={tgUsername} onChange={(e) => setTgUsername(e.target.value)} placeholder="Bot username, e.g. MarigoldHelpBot" autoComplete="off" />
                <Input value={tgToken} onChange={(e) => setTgToken(e.target.value)} placeholder="Token from @BotFather" autoComplete="off" />
              </div>
              <p className="text-xs text-muted-foreground">
                Message <span className="font-bold">@BotFather</span> on Telegram → /newbot → paste the username + token here. The token is verified with
                Telegram in real time, and your agent answers in that chat for real.
              </p>
            </div>
            {channelError && (
              <p role="alert" className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
                {channelError}
              </p>
            )}
            <div className="mt-6 flex gap-3">
              <Button type="button" variant="outline" onClick={() => setStep(2)} className="bg-card">
                Back
              </Button>
              <Button type="submit" className="flex-1 bg-canopy text-canopy-foreground hover:bg-canopy/90" disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : (
                  <>
                    <Check className="size-4" /> Open my shop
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
