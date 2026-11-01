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
import { useSession } from "@/components/session";
import { api, money } from "@/lib/client";
import { navigate } from "@/lib/router";
import { slugifySubdomain } from "@/lib/channels";
import { toast } from "sonner";
import { Check, Copy, ExternalLink, Globe, ImagePlus, Loader2, Package, Pencil, Plus, Save, Trash2, X } from "lucide-react";

type Product = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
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
  accent: string;
  published: boolean;
  telegramStatus: string;
  telegramBotUsername: string | null;
  products: Product[];
};

const SAMPLE_IMAGES = ["/demo/bread.jpg", "/demo/sneakers.jpg", "/demo/skincare.jpg"];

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
  const [slugDraft, setSlugDraft] = useState("");
  const [slugCheck, setSlugCheck] = useState<{ available: boolean; reason: string | null; suggestions: string[] } | null>(null);
  const [checkingSlug, setCheckingSlug] = useState(false);

  async function load() {
    try {
      const res = await api.get<{ shop: FullShop }>("/api/shop");
      setFull(res.shop);
      setSlugDraft(res.shop.slug);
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

  // live availability for the web-address editor
  useEffect(() => {
    const slug = slugifySubdomain(slugDraft);
    if (!full || slug === full.slug || slug.length < 3) {
      setSlugCheck(null);
      return;
    }
    setCheckingSlug(true);
    const t = setTimeout(() => {
      api
        .get<{ available: boolean; reason: string | null; suggestions: string[] }>(`/api/public/subdomain?slug=${encodeURIComponent(slug)}`)
        .then(setSlugCheck)
        .catch(() => setSlugCheck(null))
        .finally(() => setCheckingSlug(false));
    }, 350);
    return () => clearTimeout(t);
  }, [slugDraft, full]);

  async function saveSlug() {
    try {
      await api.patch("/api/shop", { action: "change_slug", slug: slugifySubdomain(slugDraft) });
      toast.success("Web address updated — your mini shop moved to the new name");
      await load();
      await refreshSession();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not rename");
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
            <div className="rounded-2xl border bg-background p-3">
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
                  <div className="flex gap-1.5">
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

            <div className="rounded-2xl border bg-background p-3">
              <p className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                <Globe className="size-3.5" /> Web address (subdomain)
              </p>
              <div className="flex items-center gap-2">
                <Input
                  value={slugDraft}
                  onChange={(e) => setSlugDraft(slugifySubdomain(e.target.value))}
                  className="font-mono"
                  aria-label="Subdomain"
                />
                <span className="shrink-0 rounded-xl bg-muted px-2.5 py-2 font-mono text-xs text-muted-foreground">.shopflow.app</span>
              </div>
              {slugDraft !== full.slug && (
                <div className="mt-2 space-y-1.5">
                  <p className={`flex items-center gap-1.5 text-xs ${slugCheck?.available ? "text-canopy" : slugCheck && !slugCheck.available ? "text-destructive" : "text-muted-foreground"}`}>
                    {checkingSlug ? "Checking availability…" : slugCheck?.available ? (
                      <><Check className="size-3.5" /> Available — save to move your shop here.</>
                    ) : (
                      slugCheck?.reason ?? "Checking availability…"
                    )}
                  </p>
                  {slugCheck && !slugCheck.available && slugCheck.suggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {slugCheck.suggestions.map((s) => (
                        <button key={s} onClick={() => setSlugDraft(s)} className="rounded-full border bg-card px-2 py-0.5 font-mono text-[11px] font-semibold text-canopy">
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                  <Button type="button" size="sm" className="bg-canopy text-canopy-foreground hover:bg-canopy/90" disabled={!slugCheck?.available || checkingSlug} onClick={saveSlug}>
                    Move shop to this address
                  </Button>
                </div>
              )}
              {slugDraft === full.slug && <p className="mt-2 text-xs text-muted-foreground">Customers reach your shop at <span className="font-mono">{full.slug}.shopflow.app</span> (and <span className="font-mono">/s/{full.slug}</span>).</p>}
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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {full.products.map((p) => (
          <Card key={p.id} className={`overflow-hidden rounded-3xl border-2 shadow-chunky ${p.active ? "" : "opacity-60"}`}>
            <div className="aspect-[4/3] bg-secondary">
              {p.imageUrl ? (
                 
                <img src={p.imageUrl} alt={p.name} className="size-full object-cover" />
              ) : (
                <div className="grid size-full place-items-center text-4xl">🛒</div>
              )}
            </div>
            <CardContent className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-bold leading-tight">{p.name}</p>
                <Badge variant="outline" className="shrink-0 rounded-full text-[10px]">{p.category ?? "—"}</Badge>
              </div>
              <div className="flex items-center justify-between text-sm">
                <p className="font-heading font-bold">{money(p.price, full.currency)}</p>
                <p className={`text-xs font-semibold ${p.stock > 0 ? "text-canopy" : "text-destructive"}`}>
                  {p.stock > 0 ? `${p.stock} in stock` : "sold out"}
                </p>
              </div>
              <div className="flex gap-1.5 pt-1">
                <Button variant="outline" size="sm" className="flex-1 gap-1.5 bg-card" onClick={() => setEditing(p)}>
                  <Pencil className="size-3.5" /> Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="px-2"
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
            </CardContent>
          </Card>
        ))}
        {full.products.length === 0 && (
          <div className="col-span-full rounded-3xl border-2 border-dashed py-12 text-center">
            <Package className="mx-auto size-8 text-muted-foreground" />
            <p className="mt-2 text-sm text-muted-foreground">No products yet — add your first one.</p>
          </div>
        )}
      </div>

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
  const [form, setForm] = useState({ name: "", price: "", stock: "20", category: "", description: "", imageUrl: "" });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (editing === "new") setForm({ name: "", price: "", stock: "20", category: "", description: "", imageUrl: "" });
    else if (p)
      setForm({
        name: p.name,
        price: String(p.price),
        stock: String(p.stock),
        category: p.category ?? "",
        description: p.description ?? "",
        imageUrl: p.imageUrl ?? "",
      });
     
  }, [editing]);

  async function save() {
    const payload = {
      name: form.name,
      price: Number(form.price) || 0,
      stock: Number(form.stock) || 0,
      category: form.category || undefined,
      description: form.description || undefined,
      imageUrl: form.imageUrl || undefined,
    };
    try {
      if (isNew) await api.post("/api/products", payload);
      else if (p) await api.patch(`/api/products/${p.id}`, payload);
      toast.success(isNew ? "Product added" : "Product updated");
      onSaved();
    } catch {
      toast.error("Could not save the product");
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
              <Input id="pe-cat" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} placeholder="Bakery" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pe-desc">Description</Label>
            <Textarea id="pe-desc" rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="48h fermented, stone-baked every morning." />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pe-img">Photo URL</Label>
            <Input id="pe-img" value={form.imageUrl} onChange={(e) => setForm((f) => ({ ...f, imageUrl: e.target.value }))} placeholder="https://… or /demo/bread.jpg" />
            <div className="flex items-center gap-2 pt-1">
              <span className="text-xs text-muted-foreground">Sample photos:</span>
              {SAMPLE_IMAGES.map((s) => (
                <button key={s} type="button" onClick={() => setForm((f) => ({ ...f, imageUrl: s }))} className="overflow-hidden rounded-lg border-2 transition-colors hover:border-marigold">
                  { }
                  <img src={s} alt="sample" className="size-10 object-cover" />
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">In production, uploads go to cloud storage — paste any image URL here.</p>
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
