"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { api, money } from "@/lib/client";
import { navigate } from "@/lib/router";
import { LogoMark } from "@/components/brand";
import { toast } from "sonner";
import { ArrowLeft, Clock, Download, MapPin, MessageCircle, Minus, Plus, Send, ShoppingBag, X } from "lucide-react";

type PublicShop = {
  name: string;
  slug: string;
  tagline: string | null;
  about: string | null;
  address: string | null;
  hours: string | null;
  logoUrl: string | null;
  whatsappNumber: string | null;
  whatsappEnabled: boolean;
  telegramBotUsername: string | null;
  telegramEnabled: boolean;
  currency: string;
  accent: string;
};
type PublicProduct = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  category: string | null;
  inStock: boolean;
};
type ChatMsg = { id: string | number; role: string; content: string };

const ACCENT: Record<string, string> = { marigold: "#f1a33c", canopy: "#0d5c3f", terracotta: "#a4603a" };

export function MiniShopView({ slug: slugParam }: { slug: string }) {
  // slug may carry a query (e.g. "marigold-market?from=landing" when the visitor
  // arrived from the landing page's "Peep at a live mini shop" button).
  const [slug, fromLanding] = useMemo(() => {
    const [s, q] = slugParam.split("?");
    return [s, new URLSearchParams(q ?? "").get("from") === "landing"];
  }, [slugParam]);
  const [data, setData] = useState<{ shop: PublicShop; products: PublicProduct[] } | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [category, setCategory] = useState("All");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [installEvent, setInstallEvent] = useState<{ prompt: () => Promise<void> } | null>(null);
  const [installHint, setInstallHint] = useState(false);

  // ── Cart cache: per-shop cart survives a refresh / same-day revisit (localStorage) ──
  const cartKey = `sf-cart-${slug}`;
  // Tracks which cart key has been (re)loaded, so the persist effect never
  // writes the previous shop's cart — or an empty one — under a new key.
  const loadedKey = useRef<string | null>(null);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      if (!alive) return;
      try {
        const raw = window.localStorage.getItem(cartKey);
        setCart(raw ? (JSON.parse(raw) as Record<string, number>) : {});
      } catch {
        setCart({});
      }
      loadedKey.current = cartKey;
    }, 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [cartKey]);
  useEffect(() => {
    if (loadedKey.current !== cartKey) return;
    try {
      if (Object.keys(cart).length) window.localStorage.setItem(cartKey, JSON.stringify(cart));
      else window.localStorage.removeItem(cartKey);
    } catch {
      /* private browsing — cart stays in memory only */
    }
  }, [cart, cartKey]);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get<{ shop: PublicShop; products: PublicProduct[] }>(`/api/public/shop/${slug}`);
        setData(res);
      } catch {
        setNotFound(true);
      }
    })();
  }, [slug]);

  // ── PWA wiring: per-shop manifest, favicon, service worker, install prompt ──
  useEffect(() => {
    const s = data?.shop;
    if (!s) return;
    const head = document.head;

    // manifest for this shop
    const manifestUrl = `/api/public/shop/${s.slug}/manifest`;
    let link = head.querySelector<HTMLLinkElement>("link[rel=manifest][data-sf]");
    if (!link) {
      link = document.createElement("link");
      link.rel = "manifest";
      link.setAttribute("data-sf", "1");
      head.appendChild(link);
    }
    link.href = manifestUrl;

    // favicon uses the shop logo when present
    let icon = head.querySelector<HTMLLinkElement>("link[rel=icon][data-sf]");
    if (!icon) {
      icon = document.createElement("link");
      icon.rel = "icon";
      icon.setAttribute("data-sf", "1");
      head.appendChild(icon);
    }
    icon.href = s.logoUrl ?? "/demo/icons/icon-192.png";

    // theme color matches the shop accent
    let meta = head.querySelector<HTMLMetaElement>("meta[name=theme-color][data-sf]");
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      meta.setAttribute("data-sf", "1");
      head.appendChild(meta);
    }
    meta.content = ACCENT[s.accent] ?? ACCENT.marigold;

    // capture the browser's install prompt
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as unknown as { prompt: () => Promise<void> });
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, [data]);

  // service worker (offline shell) — production only; dev purges stale SWs instead
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      // when an updated SW takes over a page that an older SW loaded, reload once
      // so the markup and the JS come from the same build (prevents hydration gaps)
      let refreshing = false;
      const hadController = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!hadController || refreshing) return;
        refreshing = true;
        window.location.reload();
      });
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
    }
  }, []);

  async function installApp() {
    if (installEvent) {
      try {
        await installEvent.prompt();
        const choice = await (installEvent as unknown as { userChoice: Promise<{ outcome: string }> }).userChoice;
        if (choice.outcome === "accepted") toast.success("Shop added to your home screen 🎉");
        setInstallEvent(null);
      } catch {
        setInstallHint(true);
      }
    } else {
      setInstallHint(true);
    }
  }

  const categories = useMemo(() => ["All", ...Array.from(new Set((data?.products ?? []).map((p) => p.category ?? "Other")))], [data]);
  const products = useMemo(
    () => (data?.products ?? []).filter((p) => category === "All" || (p.category ?? "Other") === category),
    [data, category]
  );

  const cartItems = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, qty]) => ({ product: data?.products.find((p) => p.id === id) ?? null, qty }))
        .filter((x): x is { product: PublicProduct; qty: number } => x.product !== null),
    [cart, data]
  );
  const cartTotal = cartItems.reduce((s, i) => s + i.product.price * i.qty, 0);
  const cartCount = cartItems.reduce((s, i) => s + i.qty, 0);

  const accent = ACCENT[data?.shop.accent ?? "marigold"] ?? ACCENT.marigold;

  function waOrderLink(customText?: string) {
    const number = (data?.shop.whatsappNumber ?? "").replace(/[^0-9]/g, "");
    const text =
      customText ??
      `Hi ${data?.shop.name ?? ""}! I'd like to order:\n${cartItems
        .map((i) => `• ${i.qty}× ${i.product.name} — ${money(i.product.price * i.qty, data?.shop.currency ?? "USD")}`)
        .join("\n")}\nTotal: ${money(cartTotal, data?.shop.currency ?? "USD")}`;
    return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
  }

  function telegramLink() {
    const username = data?.shop.telegramBotUsername ?? "";
    return `https://t.me/${username}`;
  }

  if (notFound) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="max-w-sm text-center">
          <LogoMark size={52} className="mx-auto" />
          <h1 className="mt-4 font-heading text-2xl font-bold">Shop not found</h1>
          <p className="mt-2 text-sm text-muted-foreground">This mini shop doesn't exist or isn't published yet.</p>
          <Button className="mt-5 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => navigate("/")}>
            What is ShopFlow?
          </Button>
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="grid min-h-screen place-items-center bg-background"><div className="size-8 animate-pulse rounded-full bg-canopy/30" /></div>;
  }

  const { shop } = data;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Banner */}
      <header className="relative overflow-hidden" style={{ background: accent }}>
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{ backgroundImage: "radial-gradient(rgba(255,255,255,.9) 1.4px, transparent 1.4px)", backgroundSize: "20px 20px" }}
        />
        <div className="relative mx-auto max-w-3xl px-4 py-9 text-white">
          {fromLanding && (
            <button
              onClick={() => navigate("/")}
              className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-xs font-bold backdrop-blur transition-colors hover:bg-white/30"
              aria-label="Back to the ShopFlow landing page"
            >
              <ArrowLeft className="size-3.5" /> Back to ShopFlow
            </button>
          )}
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest opacity-85">Mini shop</p>
              <h1 className="mt-1 font-heading text-3xl font-extrabold drop-shadow-sm">{shop.name}</h1>
              {shop.tagline && <p className="mt-1.5 text-sm opacity-90">{shop.tagline}</p>}
            </div>
            {shop.logoUrl ? (
               
              <img
                src={shop.logoUrl}
                alt={`${shop.name} logo`}
                className="size-14 shrink-0 rounded-2xl border-2 border-white/60 bg-white/20 object-cover backdrop-blur"
              />
            ) : (
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/20 text-2xl backdrop-blur">🛍️</span>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold">
            {shop.hours && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 backdrop-blur">
                <Clock className="size-3" /> {shop.hours}
              </span>
            )}
            {shop.address && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 backdrop-blur">
                <MapPin className="size-3" /> {shop.address}
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-32 pt-5">
        {shop.about && <p className="mb-5 rounded-2xl border-2 bg-card p-4 text-sm leading-relaxed text-muted-foreground shadow-chunky">{shop.about}</p>}

        {/* Order channels CTA — a button appears ONLY for channels the owner connected AND enabled.
            The public API already nulls whatsappNumber / telegramBotUsername when a channel is
            disconnected or switched off, so an off channel renders no button at all. */}
        {(shop.whatsappNumber || shop.telegramBotUsername) && (
          <div className="mb-6 grid gap-2.5">
            {shop.whatsappNumber && (
              <a href={waOrderLink()} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2.5 rounded-2xl bg-canopy px-5 py-4 font-heading text-base font-bold text-canopy-foreground shadow-lift transition-transform hover:-translate-y-0.5">
                <MessageCircle className="size-5" /> Order on WhatsApp
              </a>
            )}
            {shop.telegramBotUsername && (
              <a href={telegramLink()} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2.5 rounded-2xl border-2 bg-card px-5 py-3.5 font-heading text-sm font-bold shadow-chunky transition-transform hover:-translate-y-0.5">
                <Send className="size-4 text-sky-600" /> Chat on Telegram
              </a>
            )}
          </div>
        )}

        {/* PWA install — "download this shop" as an app */}
        <button
          onClick={installApp}
          className="mb-6 flex w-full items-center gap-3 rounded-2xl border-2 bg-card p-3.5 text-left shadow-chunky transition-colors hover:bg-accent/40"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-marigold/20 text-marigold-foreground">
            <Download className="size-4.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold">Download {shop.name} as an app</span>
            <span className="block text-xs text-muted-foreground">Installs on Android, iPhone, iPad and Windows — opens like a real shop app.</span>
          </span>
          <Download className="size-4 shrink-0 text-muted-foreground" />
        </button>

        {/* Category chips */}
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                category === c ? "text-white shadow-chunky" : "border-2 bg-card text-muted-foreground"
              }`}
              style={category === c ? { background: accent } : undefined}
            >
              {c}
            </button>
          ))}
        </div>

        {/* Products */}
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
          {products.map((p) => (
            <article key={p.id} className="flex flex-col overflow-hidden rounded-3xl border-2 bg-card shadow-chunky">
              <div className="relative aspect-square bg-secondary">
                {p.imageUrl ? (
                   
                  <img src={p.imageUrl} alt={p.name} className="size-full object-cover" loading="lazy" />
                ) : (
                  <div className="grid size-full place-items-center text-4xl">🛒</div>
                )}
                {!p.inStock && (
                  <span className="absolute inset-x-3 bottom-2.5 rounded-full bg-foreground/80 px-3 py-1.5 text-center text-[11px] font-bold text-background backdrop-blur">
                    Sold out today
                  </span>
                )}
              </div>
              <div className="flex flex-1 flex-col gap-1.5 p-3.5">
                <h3 className="text-sm font-bold leading-snug">{p.name}</h3>
                {p.description && <p className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">{p.description}</p>}
                <div className="mt-auto flex items-center justify-between pt-1.5">
                  <span className="font-heading text-base font-bold">{money(p.price, shop.currency)}</span>
                  {p.inStock && (
                    <button
                      onClick={() => {
                        setCart((c) => ({ ...c, [p.id]: (c[p.id] ?? 0) + 1 }));
                        toast.success(`${p.name} added`);
                      }}
                      className="grid size-11 place-items-center rounded-full text-white shadow-chunky transition-transform active:scale-90 sm:size-9"
                      style={{ background: accent }}
                      aria-label={`Add ${p.name} to order`}
                    >
                      <Plus className="size-5 sm:size-4.5" />
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
        {products.length === 0 && <p className="py-12 text-center text-sm text-muted-foreground">No products in this category yet.</p>}

        {/* Chat preview entry */}
        {(shop.whatsappNumber || shop.telegramBotUsername) && (
          <button
            onClick={() => setChatOpen(true)}
            className="mt-8 flex w-full items-center gap-3 rounded-3xl border-2 bg-card p-4 text-left shadow-chunky transition-colors hover:bg-accent/40"
          >
            <span className="grid size-11 place-items-center rounded-2xl bg-canopy text-canopy-foreground">
              <MessageCircle className="size-5" />
            </span>
            <span className="flex-1">
              <span className="block text-sm font-bold">Not ready to order?</span>
              <span className="block text-xs text-muted-foreground">Try the shop's AI assistant right here — it answers like it does on WhatsApp & Telegram.</span>
            </span>
            <Send className="size-4 text-muted-foreground" />
          </button>
        )}
      </main>

      {/* Cart bar */}
      {cartCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t-2 bg-card/95 p-3 backdrop-blur" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <Button variant="outline" className="gap-2 bg-card" onClick={() => setCartOpen(true)}>
              <ShoppingBag className="size-4" /> {cartCount} item{cartCount === 1 ? "" : "s"}
            </Button>
            {shop.whatsappNumber ? (
              <a
                href={waOrderLink()}
                target="_blank"
                rel="noreferrer"
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-canopy px-4 py-3 font-heading text-sm font-bold text-canopy-foreground shadow-chunky transition-transform hover:-translate-y-0.5"
              >
                <MessageCircle className="size-4" /> Order on WhatsApp · {money(cartTotal, shop.currency)}
              </a>
            ) : shop.telegramBotUsername ? (
              <a
                href={telegramLink()}
                target="_blank"
                rel="noreferrer"
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-canopy px-4 py-3 font-heading text-sm font-bold text-canopy-foreground shadow-chunky transition-transform hover:-translate-y-0.5"
              >
                <Send className="size-4" /> Order on Telegram · {money(cartTotal, shop.currency)}
              </a>
            ) : (
              <Button
                className="flex-1 gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90"
                onClick={() => setCartOpen(true)}
              >
                Review order · {money(cartTotal, shop.currency)}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Cart sheet */}
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="bottom" className="mx-auto max-h-[85vh] max-w-3xl rounded-t-3xl sm:bottom-4 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 sm:rounded-3xl">
          <SheetHeader className="px-0 pt-2 pb-2">
            <SheetTitle className="font-heading">Your order</SheetTitle>
          </SheetHeader>
          <div className="thin-scroll max-h-[50vh] space-y-2 overflow-y-auto">
            {cartItems.map(({ product, qty }) => (
              <div key={product.id} className="flex items-center gap-3 rounded-2xl border bg-background p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{product.name}</p>
                  <p className="text-xs text-muted-foreground">{money(product.price, shop.currency)} each</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    className="grid size-9 place-items-center rounded-full border sm:size-7"
                    onClick={() => setCart((c) => (qty > 1 ? { ...c, [product.id]: qty - 1 } : omit(c, product.id)))}
                    aria-label="Decrease quantity"
                  >
                    <Minus className="size-3.5 sm:size-3" />
                  </button>
                  <span className="w-5 text-center text-sm font-bold">{qty}</span>
                  <button
                    className="grid size-9 place-items-center rounded-full border sm:size-7"
                    onClick={() => setCart((c) => ({ ...c, [product.id]: qty + 1 }))}
                    aria-label="Increase quantity"
                  >
                    <Plus className="size-3.5 sm:size-3" />
                  </button>
                </div>
                <p className="w-16 text-right text-sm font-bold">{money(product.price * qty, shop.currency)}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between border-t pt-3">
            <span className="text-sm text-muted-foreground">Total</span>
            <span className="font-heading text-xl font-bold">{money(cartTotal, shop.currency)}</span>
          </div>
          <div className="mt-3 grid gap-2">
            {shop.whatsappNumber && (
              <a
                href={waOrderLink()}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-2 rounded-xl bg-canopy px-4 py-3.5 font-heading text-sm font-bold text-canopy-foreground"
              >
                <MessageCircle className="size-4" /> Send order on WhatsApp
              </a>
            )}
            {shop.telegramBotUsername && (
              <a
                href={telegramLink()}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-2 rounded-xl border-2 bg-card px-4 py-3 font-heading text-sm font-bold shadow-chunky"
              >
                <Send className="size-4 text-sky-600" /> Send order on Telegram
              </a>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                setCartOpen(false);
                setChatOpen(true);
              }}
            >
              Or send it in the chat preview
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Chat preview */}
      <ChatPreview open={chatOpen} onClose={() => setChatOpen(false)} slug={slug} shopName={shop.name} accent={accent} waHref={shop.whatsappNumber ? waOrderLink() : null} logoUrl={shop.logoUrl} />

      {/* Install instructions (shown when the browser can't prompt natively) */}
      <Sheet open={installHint} onOpenChange={setInstallHint}>
        <SheetContent side="bottom" className="mx-auto max-h-[85vh] max-w-3xl rounded-t-3xl sm:bottom-4 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 sm:rounded-3xl">
          <SheetHeader className="px-0 pt-2 pb-2">
            <SheetTitle className="flex items-center gap-2 font-heading">Install {shop.name} on your device</SheetTitle>
          </SheetHeader>
          <div className="space-y-2.5 text-sm text-muted-foreground">
            <p className="rounded-xl bg-secondary px-3 py-2.5 leading-relaxed text-secondary-foreground">
              <strong className="text-foreground">{PLATFORM_COPY[installPlatform()].label}:</strong>{" "}
              {PLATFORM_COPY[installPlatform()].steps}
            </p>
            <div className="space-y-1.5 text-xs">
              <p className="font-semibold text-foreground">On other devices:</p>
              {(["ios", "android", "windows"] as const)
                .filter((p) => p !== installPlatform())
                .map((p) => (
                  <p key={p}>
                    <strong className="text-foreground">{PLATFORM_COPY[p].label}:</strong> {PLATFORM_COPY[p].steps}
                  </p>
                ))}
            </div>
            <p className="rounded-xl bg-secondary px-3 py-2 text-xs text-secondary-foreground">The shop gets its own icon — {shop.logoUrl ? "your logo" : "the ShopFlow mark"} — and opens full-screen like a native app.</p>
          </div>
          <Button className="mt-4 w-full bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => setInstallHint(false)}>Got it</Button>
        </SheetContent>
      </Sheet>

      {/* Footer */}
      <footer className="mt-auto border-t bg-card">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <p className="text-xs text-muted-foreground">{shop.name} · powered by</p>
          <button onClick={() => navigate("/")} className="flex items-center gap-2">
            <LogoMark size={22} />
            <span className="font-heading text-sm font-bold">ShopFlow</span>
          </button>
        </div>
      </footer>
    </div>
  );
}

function omit(obj: Record<string, number>, key: string) {
  const { [key]: _, ...rest } = obj;
  return rest;
}

const PLATFORM_COPY: Record<"ios" | "android" | "windows", { label: string; steps: string }> = {
  ios: { label: "iPhone / iPad (Safari)", steps: 'tap the Share button ↑ → "Add to Home Screen".' },
  android: { label: "Android (Chrome)", steps: 'tap the ⋮ menu → "Install app" / "Add to Home screen".' },
  windows: { label: "Windows (Edge / Chrome)", steps: 'click the install icon in the address bar — or the ⋯ menu → "Apps" → "Install this site as an app".' },
};

function installPlatform(): "ios" | "android" | "windows" {
  if (typeof navigator === "undefined") return "android";
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Windows/i.test(ua)) return "windows";
  return "android";
}

function ChatPreview({ open, onClose, slug, shopName, accent, waHref, logoUrl }: { open: boolean; onClose: () => void; slug: string; shopName: string; accent: string; waHref: string | null; logoUrl: string | null }) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [guestName] = useState(() => `Guest ${Math.floor(100 + Math.random() * 900)}`);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs]);

  async function send() {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setText("");
    try {
      const res = await api.post<{ messages?: ChatMsg[]; agentReply?: string | null }>("/api/public/simulate", {
        slug,
        name: guestName,
        from: `+1 555 ${guestName.slice(-3)}0`,
        text: body,
      });
      if (res.messages?.length) {
        setMsgs(
          res.messages
            .filter((m) => m.role === "customer" || m.role === "agent" || m.role === "owner")
            .map((m, i) => ({ id: `${m.id}-${i}`, role: m.role, content: m.content }))
        );
      } else if (res.agentReply) {
        setMsgs((m) => [...m, { id: Date.now(), role: "agent", content: res.agentReply! }]);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Chat is unavailable right now");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" hideClose className="mx-auto flex h-[88vh] flex-col rounded-t-3xl p-0 sm:bottom-4 sm:right-auto sm:left-1/2 sm:top-16 sm:h-[82vh] sm:w-[420px] sm:-translate-x-1/2 sm:rounded-3xl">
        <SheetHeader className="flex-row items-center gap-3 space-y-0 border-b p-4" style={{ background: accent }}>
          {logoUrl ? (
             
            <img src={logoUrl} alt="" className="size-10 rounded-full border-2 border-white/60 object-cover" />
          ) : (
            <span className="grid size-10 place-items-center rounded-full bg-white/25 font-heading text-sm font-bold text-white">{shopName.slice(0, 1)}</span>
          )}
          <div className="flex-1">
            <SheetTitle className="font-heading text-base text-white">{shopName}</SheetTitle>
            <p className="text-[11px] text-white/85">AI shopkeeper · replies instantly</p>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 text-white/85 hover:text-white" aria-label="Close chat">
            <X className="size-5" />
          </button>
        </SheetHeader>

        <div ref={scrollRef} className="bg-dots thin-scroll flex-1 space-y-3 overflow-y-auto bg-background p-4">
          <div className="mx-auto w-fit rounded-full bg-muted px-3 py-1 text-[10px] text-muted-foreground">Chat preview — this is a sandbox demo of the real agent</div>
          {msgs.length === 0 && (
            <div className="flex justify-start">
              <div className="max-w-[85%] rounded-2xl rounded-bl-md border bg-card px-4 py-2.5 text-sm shadow-chunky">
                Hi! 👋 Ask me anything about our products, or tell me what you'd like to order.
              </div>
            </div>
          )}
          {msgs.map((m) => (
            <div key={m.id} className={`flex ${m.role === "customer" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-chunky ${
                  m.role === "customer" ? "rounded-br-md text-white" : "rounded-bl-md border bg-card"
                }`}
                style={m.role === "customer" ? { background: accent } : undefined}
              >
                {m.role === "owner" && <p className="mb-0.5 text-[10px] font-bold uppercase opacity-70">The owner</p>}
                {m.content}
              </div>
            </div>
          ))}
          {busy && (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-bl-md border bg-card px-4 py-2.5 text-sm text-muted-foreground shadow-chunky">typing…</div>
            </div>
          )}
        </div>

        <div className="space-y-2 border-t bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex gap-2">
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), send())}
              placeholder="Ask about a product…"
              aria-label="Chat message"
            />
            <button onClick={send} disabled={busy} className="grid size-11 shrink-0 place-items-center rounded-xl text-white shadow-chunky disabled:opacity-50" style={{ background: accent }} aria-label="Send">
              <Send className="size-4.5" />
            </button>
          </div>
          {waHref && (
            <a href={waHref} target="_blank" rel="noreferrer" className="block text-center text-[11px] font-semibold text-canopy underline-offset-2 hover:underline">
              Prefer the real thing? Continue in WhatsApp →
            </a>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
