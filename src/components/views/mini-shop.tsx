"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { api, money } from "@/lib/client";
import { navigate } from "@/lib/router";
import { LogoMark } from "@/components/brand";
import { toast } from "sonner";
import {
  ArrowLeft, ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, Clock, CreditCard, Download,
  MapPin, MessageCircle, Minus, Plus, Send, ShoppingBag, Smartphone, X,
} from "lucide-react";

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
  images: string[];
  category: string | null;
  inStock: boolean;
};
type CheckoutInfo = {
  shopName: string;
  currency: string;
  siteOrdersEnabled: boolean;
  payment: { kind: "platform" | "direct"; providerLabel: string | null; feePercent: number | null };
};

const ACCENT: Record<string, string> = { marigold: "#f1a33c", canopy: "#0d5c3f", terracotta: "#a4603a" };

export function MiniShopView({ slug: slugParam }: { slug: string }) {
  // slug may carry a query (e.g. "marigold-market?from=landing" when the visitor
  // arrived from the landing page's "Peep at a live mini shop" button).
  const [slug, fromLanding] = useMemo(() => {
    const [s, q] = slugParam.split("?");
    return [s, new URLSearchParams(q ?? "").get("from") === "landing"];
  }, [slugParam]);
  const [data, setData] = useState<{ shop: PublicShop; products: PublicProduct[]; siteOrdersEnabled?: boolean } | null>(null);
  const [checkout, setCheckout] = useState<CheckoutInfo | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [category, setCategory] = useState("All");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [detail, setDetail] = useState<PublicProduct | null>(null);
  const [checkoutMode, setCheckoutMode] = useState<"choose" | "app" | "done" | null>(null);
  const [orderResult, setOrderResult] = useState<{ ref: string; total: number; message: string } | null>(null);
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
        const res = await api.get<{ shop: PublicShop; products: PublicProduct[]; siteOrdersEnabled?: boolean }>(`/api/public/shop/${slug}`);
        setData(res);
        if (res.siteOrdersEnabled !== false) {
          api
            .get<CheckoutInfo>(`/api/public/shop/${slug}/checkout`)
            .then(setCheckout)
            .catch(() => setCheckout(null));
        }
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

    // favicon + Apple touch icon use the shop logo — the mini shop IS the app icon
    const iconHref = s.logoUrl ?? "/demo/icons/icon-192.png";
    let icon = head.querySelector<HTMLLinkElement>("link[rel=icon][data-sf]");
    if (!icon) {
      icon = document.createElement("link");
      icon.rel = "icon";
      icon.setAttribute("data-sf", "1");
      head.appendChild(icon);
    }
    icon.href = iconHref;
    let apple = head.querySelector<HTMLLinkElement>("link[rel=apple-touch-icon][data-sf]");
    if (!apple) {
      apple = document.createElement("link");
      apple.rel = "apple-touch-icon";
      apple.setAttribute("data-sf", "1");
      head.appendChild(apple);
    }
    apple.href = iconHref;

    // theme color matches the shop accent
    let meta = head.querySelector<HTMLMetaElement>("meta[name=theme-color][data-sf]");
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      meta.setAttribute("data-sf", "1");
      head.appendChild(meta);
    }
    meta.content = ACCENT[s.accent] ?? ACCENT.marigold;

    // capture the browser's install prompt (Android / Windows Chrome+Edge)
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
  const canInstallNative = Boolean(installEvent);

  function waOrderLink(customText?: string) {
    const number = (data?.shop.whatsappNumber ?? "").replace(/[^0-9]/g, "");
    const text =
      customText ??
      (cartItems.length
        ? `Hi ${data?.shop.name ?? ""}! I'd like to order:\n${cartItems
            .map((i) => `• ${i.qty}× ${i.product.name} — ${money(i.product.price * i.qty, data?.shop.currency ?? "USD")}`)
            .join("\n")}\nTotal: ${money(cartTotal, data?.shop.currency ?? "USD")}`
        : // Real greeting only — never fabricate an empty "$0" order.
          `Hi ${data?.shop.name ?? ""}! I have a question about your shop.`);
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
  const inAppOrdering = checkout?.siteOrdersEnabled !== false;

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
            <div className="min-w-0">
              {/* Download app — installs this shop as an app with its own icon */}
              <button
                onClick={installApp}
                className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-2 text-xs font-bold shadow-lift transition-transform hover:-translate-y-0.5"
                style={{ color: accent }}
                aria-label={`Install ${shop.name} as an app`}
              >
                <Download className="size-3.5" /> Download app
              </button>
              <h1 className="mt-2 font-heading text-3xl font-extrabold drop-shadow-sm">{shop.name}</h1>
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
            <article
              key={p.id}
              className="flex cursor-pointer flex-col overflow-hidden rounded-3xl border-2 bg-card shadow-chunky transition-transform hover:-translate-y-0.5"
              onClick={() => setDetail(p)}
            >
              <div className="relative aspect-square bg-secondary">
                {p.imageUrl ? (
                  <img src={p.imageUrl} alt={p.name} className="size-full object-cover" loading="lazy" />
                ) : (
                  <div className="grid size-full place-items-center text-4xl">🛒</div>
                )}
                {p.images.length > 1 && (
                  <span className="absolute right-2.5 top-2.5 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur">
                    +{p.images.length - 1} photos
                  </span>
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
                      onClick={(e) => {
                        e.stopPropagation();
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

        {/* Chat entry — goes straight to the real WhatsApp / Telegram chat */}
        {(shop.whatsappNumber || shop.telegramBotUsername) && (
          <a
            href={shop.whatsappNumber ? waOrderLink() : telegramLink()}
            target="_blank"
            rel="noreferrer"
            className="mt-8 flex w-full items-center gap-3 rounded-3xl border-2 bg-card p-4 text-left shadow-chunky transition-colors hover:bg-accent/40"
          >
            <span className="grid size-11 place-items-center rounded-2xl bg-canopy text-canopy-foreground">
              <MessageCircle className="size-5" />
            </span>
            <span className="flex-1">
              <span className="block text-sm font-bold">Not ready to order?</span>
              <span className="block text-xs text-muted-foreground">
                {shop.whatsappNumber ? "Chat with the shop's AI assistant on WhatsApp — it answers with live stock and prices." : "Chat with the shop's AI assistant on Telegram."}
              </span>
            </span>
            <Send className="size-4 text-muted-foreground" />
          </a>
        )}
      </main>

      {/* Cart bar — one button that shows the price */}
      {cartCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t-2 bg-card/95 p-3 backdrop-blur" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <Button variant="outline" className="gap-2 bg-card" onClick={() => setCartOpen(true)}>
              <ShoppingBag className="size-4" /> {cartCount} item{cartCount === 1 ? "" : "s"}
            </Button>
            <button
              onClick={() => setCheckoutMode("choose")}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 font-heading text-sm font-bold text-white shadow-chunky transition-transform hover:-translate-y-0.5"
              style={{ background: accent }}
              aria-label="Review your order"
            >
              Order · {money(cartTotal, shop.currency)} <ArrowRight className="size-4" />
            </button>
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
          <Button
            className="mt-3 w-full text-white"
            style={{ background: accent }}
            onClick={() => {
              setCartOpen(false);
              setCheckoutMode("choose");
            }}
          >
            Continue · {money(cartTotal, shop.currency)}
          </Button>
        </SheetContent>
      </Sheet>

      {/* Checkout — choose how to order, then (optionally) pay in the app */}
      <CheckoutSheet
        mode={checkoutMode}
        setMode={setCheckoutMode}
        accent={accent}
        shop={shop}
        cartItems={cartItems}
        cartTotal={cartTotal}
        cartCount={cartCount}
        checkout={checkout}
        orderResult={orderResult}
        setOrderResult={setOrderResult}
        clearCart={() => setCart({})}
        waOrderLink={waOrderLink}
        telegramLink={telegramLink}
      />

      {/* Product detail — big view with swipeable photo gallery */}
      <ProductDetail product={detail} accent={accent} currency={shop.currency} onClose={() => setDetail(null)} onAdd={(p) => {
        setCart((c) => ({ ...c, [p.id]: (c[p.id] ?? 0) + 1 }));
        toast.success(`${p.name} added`);
        setDetail(null);
      }} />

      {/* Install instructions (shown when the browser can't prompt natively) */}
      <Sheet open={installHint} onOpenChange={setInstallHint}>
        <SheetContent side="bottom" className="mx-auto max-h-[85vh] max-w-3xl rounded-t-3xl sm:bottom-4 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 sm:rounded-3xl">
          <SheetHeader className="px-0 pt-2 pb-2">
            <SheetTitle className="flex items-center gap-2 font-heading"><Smartphone className="size-4.5" /> Install {shop.name} on your device</SheetTitle>
          </SheetHeader>
          <div className="space-y-2.5 text-sm text-muted-foreground">
            {/* Android + Windows can prompt natively — an Install button sits beside the instructions */}
            {(["ios", "android", "windows"] as const).map((p) => (
              <div key={p} className="flex items-center gap-2 rounded-xl bg-secondary px-3 py-2.5">
                <p className="min-w-0 flex-1 leading-relaxed text-secondary-foreground">
                  <strong className="text-foreground">{PLATFORM_COPY[p].label}:</strong>{" "}
                  {p === installPlatform() && canInstallNative ? "tap the button to install right away." : PLATFORM_COPY[p].steps}
                </p>
                {p !== "ios" && canInstallNative && (
                  <Button size="sm" className="shrink-0 gap-1.5 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={installApp}>
                    <Download className="size-3.5" /> Install
                  </Button>
                )}
              </div>
            ))}
            <p className="rounded-xl bg-secondary px-3 py-2 text-xs text-secondary-foreground">The shop gets its own icon — {shop.logoUrl ? "its logo" : "the ShopFlow mark"} — and opens full-screen like a native app.</p>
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

/* ── Product detail modal: big photo, swipeable gallery, full description ── */
function ProductDetail({
  product,
  accent,
  currency,
  onClose,
  onAdd,
}: {
  product: PublicProduct | null;
  accent: string;
  currency: string;
  onClose: () => void;
  onAdd: (p: PublicProduct) => void;
}) {
  const [slide, setSlide] = useState(0);
  const images = product ? (product.images.length ? product.images : product.imageUrl ? [product.imageUrl] : []) : [];
  useEffect(() => {
    setSlide(0);
  }, [product?.id]);

  if (!product) return null;

  function go(delta: number) {
    setSlide((s) => Math.min(images.length - 1, Math.max(0, s + delta)));
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="bottom"
        className="mx-auto max-h-[92vh] max-w-2xl overflow-y-auto rounded-t-3xl p-0 sm:bottom-4 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 sm:rounded-3xl"
        style={{ ["--sf-sheet-b" as string]: "max(1rem, env(safe-area-inset-bottom))" }}
      >
        <div className="relative">
          <button
            onClick={onClose}
            className="absolute right-3 top-3 z-10 grid size-9 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition-colors hover:bg-black/60"
            aria-label="Close product view"
          >
            <X className="size-4.5" />
          </button>
          {images.length ? (
            <div className="relative">
              <div
                className="flex snap-x snap-mandatory overflow-x-auto no-scrollbar"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  setSlide(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
                }}
              >
                {images.map((src, i) => (
                  <div key={i} className="aspect-square w-full shrink-0 snap-center bg-secondary">
                    <img src={src} alt={`${product.name} photo ${i + 1}`} className="size-full object-cover" draggable={false} />
                  </div>
                ))}
              </div>
              {images.length > 1 && (
                <>
                  <button
                    onClick={() => go(-1)}
                    className="absolute left-2.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-foreground shadow-lift transition-transform hover:-translate-y-[calc(50%+2px)] disabled:opacity-30"
                    disabled={slide === 0}
                    aria-label="Previous photo"
                  >
                    <ChevronLeft className="size-4.5" />
                  </button>
                  <button
                    onClick={() => go(1)}
                    className="absolute right-2.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-foreground shadow-lift transition-transform hover:-translate-y-[calc(50%+2px)] disabled:opacity-30"
                    disabled={slide === images.length - 1}
                    aria-label="Next photo"
                  >
                    <ChevronRight className="size-4.5" />
                  </button>
                  <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
                    {images.map((_, i) => (
                      <span key={i} className={`size-1.5 rounded-full ${i === slide ? "bg-white" : "bg-white/45"}`} />
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="grid aspect-square w-full place-items-center bg-secondary text-7xl">🛒</div>
          )}
        </div>

        <div className="space-y-3 p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 className="font-heading text-2xl font-extrabold leading-tight">{product.name}</h2>
            <span className="shrink-0 rounded-xl px-3 py-1.5 font-heading text-lg font-bold text-white" style={{ background: accent }}>
              {money(product.price, currency)}
            </span>
          </div>
          {product.category && <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{product.category}</p>}
          {product.description && <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{product.description}</p>}
          <p className={`text-xs font-semibold ${product.inStock ? "text-canopy dark:text-canopy" : "text-destructive"}`}>
            {product.inStock ? "Available now" : "Sold out today"}
          </p>
          {product.inStock && (
            <Button className="w-full gap-2 text-white" style={{ background: accent }} onClick={() => onAdd(product)}>
              <Plus className="size-4" /> Add to order
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/* ── Checkout: one price button → WhatsApp or in-app ordering ── */
function CheckoutSheet({
  mode,
  setMode,
  accent,
  shop,
  cartItems,
  cartTotal,
  cartCount,
  checkout,
  orderResult,
  setOrderResult,
  clearCart,
  waOrderLink,
  telegramLink,
}: {
  mode: "choose" | "app" | "done" | null;
  setMode: (m: "choose" | "app" | "done" | null) => void;
  accent: string;
  shop: PublicShop;
  cartItems: { product: PublicProduct; qty: number }[];
  cartTotal: number;
  cartCount: number;
  checkout: CheckoutInfo | null;
  orderResult: { ref: string; total: number; message: string } | null;
  setOrderResult: (r: { ref: string; total: number; message: string } | null) => void;
  clearCart: () => void;
  waOrderLink: () => string;
  telegramLink: () => string;
}) {
  const [name, setName] = useState("");
  const [contactType, setContactType] = useState<"phone" | "email">("phone");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const inAppAvailable = Boolean(checkout?.siteOrdersEnabled !== false && cartCount > 0);
  const payLabel = checkout?.payment.kind === "platform" ? checkout.payment.providerLabel : null;

  useEffect(() => {
    if (mode === "choose") {
      setOrderResult(null);
    }
  }, [mode, setOrderResult]);

  async function placeOrder() {
    setBusy(true);
    try {
      const res = await api.post<{ ok: boolean; order: { ref: string; total: number }; payment: { message: string } }>(
        `/api/public/shop/${shop.slug}/order`,
        {
          items: cartItems.map(({ product, qty }) => ({ productId: product.id, qty })),
          customerName: name.trim() || undefined,
          contactType,
          contact: contact.trim(),
        }
      );
      setOrderResult({ ref: res.order.ref, total: res.order.total, message: res.payment.message });
      clearCart();
      setMode("done");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not place the order");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={mode !== null} onOpenChange={(o) => !o && setMode(null)}>
      <SheetContent side="bottom" className="mx-auto max-h-[88vh] max-w-3xl overflow-y-auto rounded-t-3xl sm:bottom-4 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 sm:rounded-3xl">
        {mode === "done" && orderResult ? (
          <>
            <SheetHeader className="px-0 pt-2 pb-2">
              <SheetTitle className="flex items-center gap-2 font-heading">
                <CheckCircle2 className="size-5 text-canopy" /> Order {orderResult.ref} placed
              </SheetTitle>
            </SheetHeader>
            <div className="space-y-3 text-sm">
              <p className="rounded-xl bg-secondary px-3 py-2.5 leading-relaxed text-secondary-foreground">{orderResult.message}</p>
              <div className="flex items-center justify-between border-t pt-3">
                <span className="text-muted-foreground">Order total</span>
                <span className="font-heading text-xl font-bold">{money(orderResult.total, shop.currency)}</span>
              </div>
              <Button className="w-full text-white" style={{ background: accent }} onClick={() => setMode(null)}>
                Keep browsing
              </Button>
            </div>
          </>
        ) : mode === "app" && inAppAvailable ? (
          <>
            <SheetHeader className="px-0 pt-2 pb-2">
              <SheetTitle className="flex items-center gap-2 font-heading">
                <CreditCard className="size-4.5" /> Order in the app · {money(cartTotal, shop.currency)}
              </SheetTitle>
            </SheetHeader>
            <div className="space-y-3 text-sm">
              {/* payment method the shop offers */}
              <p className="rounded-xl bg-secondary px-3 py-2.5 leading-relaxed text-secondary-foreground">
                <strong className="text-foreground">Payment:</strong>{" "}
                {payLabel
                  ? `${payLabel}${checkout?.payment.feePercent != null ? ` (platform fee ${checkout.payment.feePercent}% included at checkout)` : ""} — you pay right here after the shop confirms your order.`
                  : "Pay the shop directly — they will contact you to arrange payment on delivery or pickup."}
              </p>
              <div className="grid gap-2">
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name (optional)" aria-label="Your name" />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setContactType(contactType === "phone" ? "email" : "phone")}
                    className="shrink-0 rounded-xl border-2 bg-card px-3.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground"
                    aria-label="Switch between phone and email"
                  >
                    {contactType === "phone" ? "📱 Phone" : "✉️ Email"}
                  </button>
                  <Input
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    inputMode={contactType === "phone" ? "tel" : "email"}
                    placeholder={contactType === "phone" ? "+1 555 000 1234" : "you@example.com"}
                    aria-label={contactType === "phone" ? "Phone number" : "Email address"}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">Only your {contactType} is shared with {shop.name} — it represents your order.</p>
              </div>
              <div className="flex items-center justify-between border-t pt-3">
                <span className="text-muted-foreground">
                  {cartCount} item{cartCount === 1 ? "" : "s"}
                </span>
                <span className="font-heading text-xl font-bold">{money(cartTotal, shop.currency)}</span>
              </div>
              <Button
                className="w-full gap-2 text-white"
                style={{ background: accent }}
                disabled={busy || contact.trim().length < 5}
                onClick={placeOrder}
              >
                {busy ? "Placing order…" : payLabel ? `Continue with ${payLabel}` : "Place order"}
              </Button>
              <button type="button" onClick={() => setMode("choose")} className="w-full text-center text-xs font-semibold text-muted-foreground hover:text-foreground">
                Back to order options
              </button>
            </div>
          </>
        ) : (
          <>
            <SheetHeader className="px-0 pt-2 pb-2">
              <SheetTitle className="font-heading">How would you like to order?</SheetTitle>
            </SheetHeader>
            <div className="grid gap-2.5">
              {shop.whatsappNumber && (
                <a
                  href={waOrderLink()}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setMode(null)}
                  className="flex items-center gap-3 rounded-2xl bg-canopy px-5 py-4 font-heading text-base font-bold text-canopy-foreground shadow-chunky transition-transform hover:-translate-y-0.5"
                >
                  <MessageCircle className="size-5" />
                  <span className="flex-1">Order on WhatsApp</span>
                  <span className="text-sm font-semibold opacity-80">{money(cartTotal, shop.currency)}</span>
                </a>
              )}
              {shop.telegramBotUsername && !shop.whatsappNumber && (
                <a
                  href={telegramLink()}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setMode(null)}
                  className="flex items-center gap-3 rounded-2xl border-2 bg-card px-5 py-3.5 font-heading text-sm font-bold shadow-chunky transition-transform hover:-translate-y-0.5"
                >
                  <Send className="size-4 text-sky-600 dark:text-sky-400" />
                  <span className="flex-1">Order on Telegram</span>
                  <span className="text-sm font-semibold text-muted-foreground">{money(cartTotal, shop.currency)}</span>
                </a>
              )}
              {inAppAvailable && (
                <button
                  onClick={() => setMode("app")}
                  className="flex items-center gap-3 rounded-2xl border-2 bg-card px-5 py-3.5 text-left font-heading text-sm font-bold shadow-chunky transition-transform hover:-translate-y-0.5"
                >
                  <span className="grid size-9 place-items-center rounded-xl text-white" style={{ background: accent }}>
                    <CreditCard className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block">Order in the app</span>
                    <span className="block text-xs font-medium text-muted-foreground">
                      {payLabel ? `Pay with ${payLabel} right here` : "Pay the shop directly on delivery or pickup"}
                    </span>
                  </span>
                  <span className="text-sm font-semibold text-muted-foreground">{money(cartTotal, shop.currency)}</span>
                </button>
              )}
              {!inAppAvailable && (
                <p className="rounded-xl bg-secondary px-3 py-2.5 text-xs text-secondary-foreground">
                  In-app ordering is being set up for this shop — order on {shop.whatsappNumber ? "WhatsApp" : "Telegram"} for now.
                </p>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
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
