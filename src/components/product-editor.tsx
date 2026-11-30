"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { CategorySelect } from "@/components/ui/category-select";
import { api } from "@/lib/client";
import { toast } from "sonner";
import { ImagePlus, Loader2, X } from "lucide-react";

export type EditorProduct = {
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

const SAMPLE_IMAGES = ["/demo/bread.jpg", "/demo/sneakers.jpg", "/demo/skincare.jpg"];

/** Admin-configured limits (platform settings) — fetched once per editor session. */
export async function fetchImageLimits(): Promise<{ maxImagesPerProduct: number; maxImageKb: number }> {
  try {
    const cfg = await api.get<{ maxImagesPerProduct: number; maxImageKb: number }>("/api/shop/inventory-config");
    return { maxImagesPerProduct: cfg.maxImagesPerProduct, maxImageKb: cfg.maxImageKb };
  } catch {
    return { maxImagesPerProduct: 5, maxImageKb: 600 };
  }
}

/** Downscale an image file to a ≤512px PNG data URL (keeps storage + pages light). */
export async function fileToPngDataUrl(file: File, max = 512): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

/**
 * The one product form, shared by the Shop builder and the Inventory view —
 * add or edit a product with photos, price, stock and category.
 */
export function ProductEditor({
  editing,
  currency,
  onClose,
  onSaved,
}: {
  editing: EditorProduct | "new" | null;
  currency: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNew = editing === "new";
  const p = editing && editing !== "new" ? editing : null;
  const [form, setForm] = useState({
    name: "",
    price: "",
    stock: "20",
    category: "",
    description: "",
    images: [] as string[],
    active: true,
  });
  const [imgUrl, setImgUrl] = useState("");
  const [limits, setLimits] = useState({ maxImagesPerProduct: 5, maxImageKb: 600 });
  const [imgBusy, setImgBusy] = useState(false);
  const imgInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void fetchImageLimits().then(setLimits);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (editing === "new") setForm({ name: "", price: "", stock: "20", category: "", description: "", images: [], active: true });
    else if (p)
      setForm({
        name: p.name,
        price: String(p.price),
        stock: String(p.stock),
        category: p.category ?? "",
        description: p.description ?? "",
        // never trust a raw JSON string arriving as images
        images: (Array.isArray(p.images) && p.images.length ? p.images : p.imageUrl ? [p.imageUrl] : []) as string[],
        active: p.active,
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
      active: form.active,
    };
    try {
      if (isNew) await api.post("/api/products", payload);
      else if (p) await api.patch(`/api/products/${p.id}`, payload);
      toast.success(isNew ? "Product added to your inventory" : "Product updated");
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
          <div className="flex items-center justify-between rounded-2xl border bg-background px-3.5 py-2.5">
            <div>
              <p className="text-sm font-bold">Show on the mini shop</p>
              <p className="text-xs text-muted-foreground">Hidden products stay in your inventory but disappear from the storefront.</p>
            </div>
            <Switch checked={form.active} onCheckedChange={(v) => setForm((f) => ({ ...f, active: v }))} aria-label="Show on mini shop" />
          </div>
          <div className="space-y-1.5">
            <Label>
              Photos ({form.images.length}/{limits.maxImagesPerProduct})
            </Label>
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
