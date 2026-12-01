"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ProductEditor, type EditorProduct } from "@/components/product-editor";
import { api, money } from "@/lib/client";
import { toast } from "sonner";
import { Boxes, Loader2, Minus, Plus, Search, SquarePen, Trash2, TriangleAlert, PackageCheck, PackageX } from "lucide-react";

/**
 * Inventory — the stock side of the products, laid out like a POS back office:
 * search + "Add product" at the top, one row per item with a live count you can
 * step, plus edit and delete on every row. Whatever is listed here is what the
 * mini shop sells and the AI agent knows; every sale reduces the counts.
 */

type InvProduct = EditorProduct;

type Thresholds = { lowStockThreshold: number; maxImagesPerProduct: number; maxImageKb: number; siteOrdersEnabled: boolean; soldByProduct?: Record<string, number> };

export function InventoryView() {
  const [products, setProducts] = useState<InvProduct[] | null>(null);
  const [thresholds, setThresholds] = useState<Thresholds>({ lowStockThreshold: 5, maxImagesPerProduct: 5, maxImageKb: 600, siteOrdersEnabled: true });
  const [sold, setSold] = useState<Record<string, number>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [currency, setCurrency] = useState("USD");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<InvProduct | "new" | null>(null);
  const [deleting, setDeleting] = useState<InvProduct | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ shop: { currency: string; products: InvProduct[] } }>("/api/shop");
      setProducts(res.shop.products);
      setCurrency(res.shop.currency);
      setEdits(Object.fromEntries(res.shop.products.map((p) => [p.id, String(p.stock)])));
    } catch {
      toast.error("Could not load inventory");
    }
    try {
      const cfg = await api.get<Thresholds>("/api/shop/inventory-config");
      setSold(cfg.soldByProduct ?? {});
      setThresholds(cfg);
    } catch {
      /* defaults are fine */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveStock(p: InvProduct, value: string) {
    const stock = Math.max(0, Math.floor(Number(value) || 0));
    setBusy(p.id);
    try {
      await api.patch(`/api/inventory/${p.id}`, { stock });
      setProducts((cur) => (cur ?? []).map((x) => (x.id === p.id ? { ...x, stock } : x)));
      toast.success(`${p.name} → ${stock} in stock`);
      await load();
    } catch {
      toast.error("Could not update stock");
    } finally {
      setBusy(null);
    }
  }

  async function nudge(p: InvProduct, delta: number) {
    const next = Math.max(0, p.stock + delta);
    await saveStock(p, String(next));
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.del(`/api/products/${deleting.id}`);
      toast.success(`${deleting.name} moved to the trash — an admin can restore it`);
      setDeleting(null);
      await load();
    } catch {
      toast.error("Could not delete the product");
    } finally {
      setDeleteBusy(false);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products ?? [];
    if (!q) return list;
    return list.filter((p) => p.name.toLowerCase().includes(q) || (p.category ?? "").toLowerCase().includes(q));
  }, [products, query]);

  const summary = useMemo(() => {
    const list = products ?? [];
    const low = list.filter((p) => p.active && p.stock > 0 && p.stock <= thresholds.lowStockThreshold).length;
    const out = list.filter((p) => p.active && p.stock === 0).length;
    const value = list.reduce((s, p) => s + p.price * p.stock, 0);
    return { low, out, value, total: list.length };
  }, [products, thresholds.lowStockThreshold]);

  if (products === null) {
    return <div className="grid h-64 place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Heading + add product (POS-style toolbar) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-heading text-2xl font-bold">Inventory</h2>
          <p className="text-sm text-muted-foreground">What the shop sells — the mini shop and the AI agent both use these counts, and every sale reduces them.</p>
        </div>
        <Button className="gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => setEditing("new")}>
          <Plus className="size-4" /> Add product
        </Button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="rounded-2xl border-2 shadow-chunky">
          <CardContent className="p-5">
            <Boxes className="mb-3 size-5 text-canopy" />
            <p className="font-heading text-2xl font-bold">{summary.total}</p>
            <p className="text-xs text-muted-foreground">Products tracked</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-2 shadow-chunky">
          <CardContent className="p-5">
            <TriangleAlert className="mb-3 size-5 text-marigold dark:text-marigold" />
            <p className="font-heading text-2xl font-bold">{summary.low}</p>
            <p className="text-xs text-muted-foreground">Low stock (≤ {thresholds.lowStockThreshold})</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-2 shadow-chunky">
          <CardContent className="p-5">
            <PackageX className="mb-3 size-5 text-destructive" />
            <p className="font-heading text-2xl font-bold">{summary.out}</p>
            <p className="text-xs text-muted-foreground">Sold out</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-2 shadow-chunky">
          <CardContent className="p-5">
            <PackageCheck className="mb-3 size-5 text-canopy" />
            <p className="font-heading text-2xl font-bold">{money(summary.value, currency)}</p>
            <p className="text-xs text-muted-foreground">Stock value at sale prices</p>
          </CardContent>
        </Card>
      </div>

      {/* Search */}
      {products.length > 5 && (
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products or categories…" className="bg-card pl-9" aria-label="Search inventory" />
        </div>
      )}

      {/* Stock table */}
      {filtered.length > 0 ? (
        <div className="overflow-hidden rounded-3xl border-2 bg-card shadow-chunky">
          <div className="hidden items-center gap-3 border-b bg-secondary/60 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground sm:flex">
            <div className="size-11 shrink-0" aria-hidden="true" />
            <p className="min-w-0 flex-1">Product</p>
            <p className="w-16 shrink-0 text-right">Sold</p>
            <p className="w-24 shrink-0 text-right">Price</p>
            <p className="w-44 shrink-0 text-center">In stock</p>
            <p className="w-24 shrink-0">Status</p>
            <p className="w-[74px] shrink-0 text-right">Actions</p>
          </div>
          <div className="divide-y">
            {filtered.map((p) => {
              const low = p.stock > 0 && p.stock <= thresholds.lowStockThreshold;
              const out = p.stock === 0;
              return (
                <div key={p.id} className={`flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap sm:px-4 ${p.active ? "" : "opacity-60"}`}>
                  <div className="size-11 shrink-0 overflow-hidden rounded-xl border bg-secondary">
                    {p.imageUrl ? <img src={p.imageUrl} alt={p.name} className="size-full object-cover" /> : <div className="grid size-full place-items-center text-lg">📦</div>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-bold">{p.name}</p>
                      {!p.active && <Badge variant="outline" className="rounded-full text-[10px]">hidden</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">{p.category ?? "—"}</p>
                  </div>
                  <p className="w-16 shrink-0 text-right font-mono text-sm text-muted-foreground">{sold[p.id] ?? 0}</p>
                  <p className="w-24 shrink-0 text-right font-heading text-sm font-bold">{money(p.price, currency)}</p>
                  <div className="flex w-44 shrink-0 items-center justify-center gap-2">
                    <Button variant="outline" size="icon" className="size-8 bg-card" aria-label={`Remove one ${p.name}`} onClick={() => nudge(p, -1)} disabled={busy === p.id}>
                      <Minus className="size-3.5" />
                    </Button>
                    <Input
                      value={edits[p.id] ?? ""}
                      onChange={(e) => setEdits((s) => ({ ...s, [p.id]: e.target.value.replace(/[^0-9]/g, "") }))}
                      onBlur={() => edits[p.id] !== String(p.stock) && saveStock(p, edits[p.id] ?? "0")}
                      onKeyDown={(e) => e.key === "Enter" && saveStock(p, edits[p.id] ?? "0")}
                      inputMode="numeric"
                      className={`w-16 text-center font-mono ${out ? "text-destructive" : low ? "text-marigold-foreground dark:text-marigold" : ""}`}
                      aria-label={`Stock count of ${p.name}`}
                    />
                    <Button variant="outline" size="icon" className="size-8 bg-card" aria-label={`Add one ${p.name}`} onClick={() => nudge(p, 1)} disabled={busy === p.id}>
                      <Plus className="size-3.5" />
                    </Button>
                  </div>
                  <div className="w-24 shrink-0">
                    {out ? (
                      <Badge className="rounded-full bg-destructive/15 text-destructive">Sold out</Badge>
                    ) : low ? (
                      <Badge className="rounded-full bg-marigold text-marigold-foreground dark:bg-marigold/20 dark:text-marigold">Low</Badge>
                    ) : (
                      <Badge variant="outline" className="rounded-full border-transparent bg-canopy/10 text-canopy dark:text-canopy">In stock</Badge>
                    )}
                  </div>
                  <div className="flex w-[74px] shrink-0 items-center justify-end gap-1">
                    <Button variant="outline" size="icon" className="size-8 bg-card" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
                      <SquarePen className="size-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="size-8 text-destructive hover:bg-destructive/10 hover:text-destructive" aria-label={`Delete ${p.name}`} onClick={() => setDeleting(p)}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border-2 border-dashed py-12 text-center">
          <Boxes className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">
            {query ? "Nothing matches that search." : "No products yet — press “Add product” to create your first one."}
          </p>
        </div>
      )}

      {/* Add / edit product */}
      <ProductEditor
        editing={editing}
        currency={currency}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          void load();
        }}
      />

      {/* Delete confirmation — moves to the platform trash */}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "product"}?`}
        description="The product disappears from the mini shop and the agent's catalog. It moves to the platform trash — not destroyed — so an admin can restore it."
        confirmLabel={deleteBusy ? "Deleting…" : "Delete product"}
        tone="destructive"
        busy={deleteBusy}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
