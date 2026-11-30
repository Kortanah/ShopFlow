"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CountrySelect } from "@/components/ui/country-select";
import { CurrencySelect } from "@/components/ui/currency-select";
import { CategorySelect } from "@/components/ui/category-select";
import { useSession } from "@/components/session";
import { api, money } from "@/lib/client";
import { navigate } from "@/lib/router";
import { toast } from "sonner";
import { Banknote, Check, Copy, ExternalLink, Globe, ImagePlus, Loader2, Lock, Package, Pencil, Plus, Save, Trash2, X } from "lucide-react";

type Product = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  images: string[] | null;
  category: string | null;
  stock: number;
  active: boolean;
};

type FullShop = {
  name: string;
  slug: string;
  tagline: string | null;
  about: string | null;
  address: string | null;
  hours: string | null;
  logoUrl: string | null;
  currency: string;
  country: string | null;
  accent: string;
  published: boolean;
  telegramStatus: string;
  telegramBotUsername: string | null;
  products: Product[];
};

const SAMPLE_IMAGES = ["/demo/bread.jpg", "/demo/sneakers.jpg", "/demo/skincare.jpg"];

/** Admin-configured limits (platform settings) — fetched by the product editor. */
async function fetchImageLimits(): Promise<{ maxImagesPerProduct: number; maxImageKb: number }> {
  try {
    const cfg = await api.get<{ maxImagesPerProduct: number; maxImageKb: number }>("/api/shop/inventory-config");
    return { maxImagesPerProduct: cfg.maxImagesPerProduct, maxImageKb: cfg.maxImageKb };
  } catch {
    return { maxImagesPerProduct: 5, maxImageKb: 600 };
  }
}

/** Downscale an image file to a ≤512px PNG data URL. */
async function fileToPngDataUrl(file: File, max = 512): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}
const ACCENTS = [
  { key: "marigold", label: "Marigold", swatch: "#f1a33c" },
  { key: "canopy", label: "Deep green", swatch: "#0d5c3f" },
  { key: "terracotta", label: "Terracotta", swatch: "#a4603a" },
];

export function ShopBuilderView() {
  const { shop, refresh: refreshSession } = useSession();
  const [full, setFull] = useState<FullShop | null>(null);
  const [savingShop, setSavingShop] = useState(false);
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  async function load() {
    try {
      const res = await api.get<{ shop: FullShop }>("/api/shop");
      setFull(res.shop);
    } catch {
      toast.error("Could not load your shop");
    }
  }
  useEffect(() => {
    load();
  }, []);

  const shopForm = useMemo(
    () =>
      full
        ? {
            name: full.name,
            tagline: full.tagline ?? "",
            about: full.about ?? "",
            address: full.address ?? "",
            hours: full.hours ?? "",
            currency: full.currency,
            country: full.country ?? "",
            accent: full.accent,
          }
        : null,
    [full]
  );

  async function saveShop() {
    if (!shopForm) return;
    setSavingShop(true);
    try {
      await api.patch("/api/shop", shopForm);
      toast.success("Shop details saved");
      await load();
      await refreshSession();
    } catch {
      toast.error("Could not save");
    } finally {
      setSavingShop(false);
    }
  }

  async function togglePublish(published: boolean) {
    try {
      await api.patch("/api/shop", { published });
      setFull((f) => (f ? { ...f, published } : f));
      await refreshSession();
      toast.success(published ? "Your mini shop is live" : "Mini shop hidden from the public");
    } catch {
      toast.error("Could not update");
    }
  }

  async function uploadLogo(file: File | undefined) {
    if (!file) return;
    try {
      const dataUrl = await fileToPngDataUrl(file);
      const res = await api.post<{ logoUrl: string }>("/api/shop/logo", { dataUrl });
      setFull((f) => (f ? { ...f, logoUrl: res.logoUrl } : f));
      await refreshSession();
      toast.success("Logo saved — it now brands your mini shop and its app icon");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    }
  }

  async function removeLogo() {
    try {
      await api.del("/api/shop/logo");
      setFull((f) => (f ? { ...f, logoUrl: null } : f));
      await refreshSession();
      toast.success("Logo removed");
    } catch {
      toast.error("Could not remove the logo");
    }
  }

  async function copyLink() {
    if (!shop) return;
    const url = `${window.location.origin}/s/${shop.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied — paste it anywhere");
    } catch {
      toast.error(url);
    }
  }

  if (!full || !shopForm) {
    return (
      <div className="grid h-64 place-items-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const activeCount = full.products.filter((p) => p.active).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-bold">Shop builder</h2>
          <p className="text-sm text-muted-foreground">
            {activeCount} product{activeCount === 1 ? "" : "s"} live · {full.published ? "mini shop is public" : "mini shop is hidden"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="gap-2 bg-card" onClick={copyLink}>
            <Copy className="size-4" /> Copy link
          </Button>
          <Button variant="outline" className="gap-2 bg-card" onClick={() => navigate(`/s/${shop?.slug}`)}>
            <ExternalLink className="size-4" /> Preview
          </Button>
          <div className="flex items-center gap-2.5 rounded-xl border-2 bg-card px-3.5 py-2 shadow-chunky">
            <span className="text-sm font-semibold">{full.published ? "Live" : "Hidden"}</span>
            <Switch checked={full.published} onCheckedChange={togglePublish} aria-label="Publish mini shop" />
          </div>
        </div>
      </div>

      {/* Shop details */}
      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="font-heading text-base">Shop details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Logo + web address */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 rounded-2xl border bg-background p-3">
              <p className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                <ImagePlus className="size-3.5" /> Shop logo
              </p>
              <div className="flex items-center gap-3">
                <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl border-2 border-dashed bg-card">
                  {full.logoUrl ? (
                     
                    <img src={full.logoUrl} alt="Shop logo" className="size-full object-cover" />
                  ) : (
                    <ImagePlus className="size-6 text-muted-foreground" />
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-1.5">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    aria-label="Upload shop logo"
                    onChange={(e) => uploadLogo(e.target.files?.[0])}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    <Button type="button" variant="outline" size="sm" className="bg-card" onClick={() => logoInputRef.current?.click()}>
                      {full.logoUrl ? "Change" : "Upload"}
                    </Button>
                    {full.logoUrl && (
                      <Button type="button" variant="ghost" size="sm" onClick={removeLogo}>
                        <X className="size-3.5" /> Remove
                      </Button>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">Square PNG/JPG ≤500KB. Used on the mini shop, chat avatar and PWA icon.</p>
                </div>
              </div>
            </div>

            <div className="min-w-0 rounded-2xl border bg-background p-3">
              <p className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                <Globe className="size-3.5" /> Web address (subdomain)
              </p>
              <div className="flex items-center gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border-2 bg-muted/50 px-3 py-2.5">
                  <Lock className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate font-mono text-sm">{full.slug}</span>
                </div>
                <Button type="button" variant="outline" size="sm" className="shrink-0 gap-1.5 bg-card" onClick={copyLink}>
                  <Copy className="size-3.5" /> Copy
                </Button>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                Your web address is permanent: <span className="font-mono">{full.slug}.shopflow.app</span> (and <span className="font-mono">/s/{full.slug}</span>).
                Only a ShopFlow platform admin can change it — contact support if you ever need to move.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sb-name">Shop name</Label>
              <Input id="sb-name" value={shopForm.name} onChange={(e) => setFull((f) => (f ? { ...f, name: e.target.value } : f))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sb-tag">Tagline</Label>
              <Input id="sb-tag" value={shopForm.tagline} onChange={(e) => setFull((f) => (f ? { ...f, tagline: e.target.value } : f))} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sb-about">About</Label>
            <Textarea id="sb-about" rows={3} value={shopForm.about} onChange={(e) => setFull((f) => (f ? { ...f, about: e.target.value } : f))} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sb-addr">Address</Label>
              <Input id="sb-addr" value={shopForm.address} onChange={(e) => setFull((f) => (f ? { ...f, address: e.target.value } : f))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sb-hours">Opening hours</Label>
              <Input id="sb-hours" value={shopForm.hours} onChange={(e) => setFull((f) => (f ? { ...f, hours: e.target.value } : f))} />
            </div>
          </div>
          {/* Country + currency — what you get paid in, shown across the whole shop */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5">
                <Globe className="size-3.5" /> Country
              </Label>
              <CountrySelect value={full.country} placeholder="Not set" onChange={(iso) => setFull((f) => (f ? { ...f, country: iso } : f))} />
            </div>
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5">
                <Banknote className="size-3.5" /> Currency
              </Label>
              <CurrencySelect value={full.currency} onChange={(code) => setFull((f) => (f ? { ...f, currency: code } : f))} />
              <p className="text-xs text-muted-foreground">Used everywhere: mini shop, orders, agent replies and product prices.</p>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Mini shop accent</Label>
            <div className="flex flex-wrap gap-2.5">
              {ACCENTS.map((a) => (
                <button
                  key={a.key}
                  onClick={() => setFull((f) => (f ? { ...f, accent: a.key } : f))}
                  className={`flex items-center gap-2 rounded-xl border-2 px-3.5 py-2 text-xs font-semibold transition-colors ${
                    full.accent === a.key ? "border-foreground bg-accent" : "bg-background"
                  }`}
                >
                  <span className="size-4 rounded-full" style={{ background: a.swatch }} />
                  {a.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Pick the theme color for your mini shop, then press “Save details” to keep it.</p>
          </div>
          <Button className="gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={saveShop} disabled={savingShop}>
            {savingShop ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save details
          </Button>
        </CardContent>
      </Card>

      {/* Products */}
      <div className="flex items-center justify-between">
        <h3 className="font-heading text-lg font-bold">Products</h3>
        <Button className="gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => setEditing("new")}>
          <Plus className="size-4" /> Add product
        </Button>
      </div>

      {full.products.length > 0 && (
        <div className="overflow-hidden rounded-3xl border-2 bg-card shadow-chunky">
          {/* Table header — desktop only */}
          <div className="hidden items-center gap-3 border-b bg-secondary/60 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground sm:flex">
            <div className="size-11 shrink-0" aria-hidden="true" />
            <p className="min-w-0 flex-1">Product</p>
            <p className="w-24 shrink-0">Price</p>
            <p className="w-24 shrink-0">Stock</p>
            <p className="w-[178px] shrink-0 text-right">Actions</p>
          </div>
          <div className="divide-y">
            {full.products.map((p) => (
              <div key={p.id} className={`flex items-center gap-3 p-3 sm:px-4 ${p.active ? "" : "opacity-60"}`}>
                <div className="size-11 shrink-0 overflow-hidden rounded-xl border bg-secondary">
                  {p.imageUrl ? (
                    <img src={p.imageUrl} alt={p.name} className="size-full object-cover" />
                  ) : (
                    <div className="grid size-full place-items-center text-lg">🛒</div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-bold">{p.name}</p>
                    <Badge variant="outline" className="hidden shrink-0 rounded-full text-[10px] sm:inline-flex">
                      {p.category ?? "—"}
                    </Badge>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground sm:hidden">
                    {money(p.price, full.currency)} · {p.stock > 0 ? `${p.stock} in stock` : "Sold out"}
                  </p>
                </div>
                <p className="hidden w-24 shrink-0 font-heading text-sm font-bold sm:block">{money(p.price, full.currency)}</p>
                <p className={`hidden w-24 shrink-0 text-xs font-semibold sm:block ${p.stock > 0 ? "text-canopy" : "text-destructive"}`}>
                  {p.stock > 0 ? `${p.stock} in stock` : "Sold out"}
                </p>
                <div className="flex shrink-0 items-center gap-1 sm:w-[178px] sm:justify-end">
                  <Button variant="outline" size="sm" className="gap-1.5 bg-card px-2.5" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
                    <Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="px-2.5"
                    aria-label={p.active ? `Hide ${p.name}` : `Show ${p.name}`}
                    onClick={async () => {
                      await api.patch(`/api/products/${p.id}`, { active: !p.active });
                      await load();
                    }}
                  >
                    {p.active ? "Hide" : "Show"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="px-2 text-destructive hover:text-destructive"
                    aria-label={`Delete ${p.name}`}
                    onClick={async () => {
                      await api.del(`/api/products/${p.id}`);
                      toast.success("Product removed");
                      await load();
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {full.products.length === 0 && (
        <div className="rounded-3xl border-2 border-dashed py-12 text-center">
          <Package className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">No products yet — add your first one.</p>
        </div>
      )}

      {/* Editor dialog */}
      <ProductEditor
        editing={editing}
        currency={full.currency}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          load();
        }}
      />
    </div>
  );
}

function ProductEditor({
  editing,
  currency,
  onClose,
  onSaved,
}: {
  editing: Product | "new" | null;
  currency: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNew = editing === "new";
  const p = editing && editing !== "new" ? editing : null;
  const [form, setForm] = useState({ name: "", price: "", stock: "20", category: "", description: "", images: [] as string[] });
  const [imgUrl, setImgUrl] = useState("");
  const [limits, setLimits] = useState({ maxImagesPerProduct: 5, maxImageKb: 600 });
  const [imgBusy, setImgBusy] = useState(false);
  const imgInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void fetchImageLimits().then(setLimits);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (editing === "new") setForm({ name: "", price: "", stock: "20", category: "", description: "", images: [] });
    else if (p)
      setForm({
        name: p.name,
        price: String(p.price),
        stock: String(p.stock),
        category: p.category ?? "",
        description: p.description ?? "",
        images: p.images?.length ? p.images : p.imageUrl ? [p.imageUrl] : [],
      });
  }, [editing, p]);

  /** Add a photo: uploaded files are downscaled to a compact data URL first. */
  async function addImage(fileOrUrl: File | string) {
    if (form.images.length >= limits.maxImagesPerProduct) {
      toast.error(`Up to ${limits.maxImagesPerProduct} photos per product`);
      return;
    }
    try {
      setImgBusy(true);
      let dataUrl: string;
      if (typeof fileOrUrl === "string") {
        dataUrl = fileOrUrl.trim();
        if (!/^(https?:\/\/|\/demo\/)/.test(dataUrl)) {
          toast.error("Enter a full image URL (https://…)");
          return;
        }
      } else {
        dataUrl = await fileToPngDataUrl(fileOrUrl);
        if (dataUrl.length * 0.75 > limits.maxImageKb * 1024) {
          toast.error(`That photo is too large (over ${limits.maxImageKb} KB after compression)`);
          return;
        }
      }
      setForm((f) => ({ ...f, images: [...f.images, dataUrl] }));
      setImgUrl("");
    } catch {
      toast.error("Could not add that photo");
    } finally {
      setImgBusy(false);
    }
  }

  async function save() {
    const payload = {
      name: form.name,
      price: Number(form.price) || 0,
      stock: Number(form.stock) || 0,
      category: form.category || undefined,
      description: form.description || undefined,
      images: form.images,
    };
    try {
      if (isNew) await api.post("/api/products", payload);
      else if (p) await api.patch(`/api/products/${p.id}`, payload);
      toast.success(isNew ? "Product added" : "Product updated");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the product");
    }
  }

  return (
    <Dialog open={editing !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading">{isNew ? "Add a product" : "Edit product"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="pe-name">Name *</Label>
            <Input id="pe-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Country Sourdough Loaf" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pe-price">Price ({currency})</Label>
              <Input id="pe-price" inputMode="decimal" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} placeholder="6.50" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pe-stock">Stock</Label>
              <Input id="pe-stock" inputMode="numeric" value={form.stock} onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pe-cat">Category</Label>
              <CategorySelect id="pe-cat" value={form.category} onChange={(category) => setForm((f) => ({ ...f, category }))} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pe-desc">Description</Label>
            <Textarea id="pe-desc" rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="48h fermented, stone-baked every morning." />
          </div>
          <div className="space-y-1.5">
            <Label>Photos ({form.images.length}/{limits.maxImagesPerProduct})</Label>
            {form.images.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {form.images.map((src, i) => (
                  <div key={i} className="group relative">
                    <img src={src} alt={`Photo ${i + 1}`} className={`size-16 rounded-xl border-2 object-cover ${i === 0 ? "border-canopy" : ""}`} />
                    {i === 0 && <span className="absolute inset-x-0 bottom-0 rounded-b-xl bg-canopy/85 py-0.5 text-center text-[9px] font-bold text-canopy-foreground">cover</span>}
                    <button
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, images: f.images.filter((_, j) => j !== i) }))}
                      className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-destructive text-white shadow-chunky"
                      aria-label={`Remove photo ${i + 1}`}
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <input
              ref={imgInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              aria-label="Upload a product photo"
              onChange={(e) => e.target.files?.[0] && addImage(e.target.files[0])}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" className="gap-1.5 bg-card" onClick={() => imgInputRef.current?.click()} disabled={imgBusy || form.images.length >= limits.maxImagesPerProduct}>
                {imgBusy ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />} Upload
              </Button>
              <Input
                value={imgUrl}
                onChange={(e) => setImgUrl(e.target.value)}
                placeholder="…or paste an image URL"
                className="h-9 max-w-56 flex-1 text-xs"
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), imgUrl.trim() && addImage(imgUrl))}
              />
              <Button type="button" variant="outline" size="sm" className="bg-card" onClick={() => imgUrl.trim() && addImage(imgUrl)} disabled={imgBusy || !imgUrl.trim() || form.images.length >= limits.maxImagesPerProduct}>
                Add
              </Button>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <span className="text-xs text-muted-foreground">Samples:</span>
              {SAMPLE_IMAGES.map((sm) => (
                <button key={sm} type="button" onClick={() => addImage(sm)} disabled={form.images.length >= limits.maxImagesPerProduct} className="overflow-hidden rounded-lg border-2 transition-colors hover:border-marigold disabled:opacity-40">
                  <img src={sm} alt="sample" className="size-10 object-cover" />
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">The first photo is the cover. Extra photos show in the mini shop — customers swipe through them.</p>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" className="bg-card" onClick={onClose}>
              Cancel
            </Button>
            <Button className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={save} disabled={!form.name.trim()}>
              {isNew ? "Add product" : "Save changes"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
