"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { api, money } from "@/lib/client";
import { toast } from "sonner";
import { Boxes, Loader2, Minus, Plus, TriangleAlert, PackageCheck, PackageX } from "lucide-react";

/**
 * Inventory — the stock side of the products. Whatever is listed on the mini
 * shop and known to the AI agent lives here: adjust counts, see what is low or
 * sold out. Every sale (agent chat order or in-app order) deducts stock here
 * automatically.
 */

type InvProduct = {
  id: string;
  name: string;
  price: number;
  stock: number;
  category: string | null;
  active: boolean;
  imageUrl: string | null;
};

type Thresholds = { lowStockThreshold: number; maxImagesPerProduct: number; maxImageKb: number; siteOrdersEnabled: boolean };

export function InventoryView() {
  const [products, setProducts] = useState<InvProduct[] | null>(null);
  const [thresholds, setThresholds] = useState<Thresholds>({ lowStockThreshold: 5, maxImagesPerProduct: 5, maxImageKb: 600, siteOrdersEnabled: true });
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [currency, setCurrency] = useState("USD");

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-bold">Inventory</h2>
          <p className="text-sm text-muted-foreground">What the shop sells — the mini shop and the AI agent both use these counts, and every sale reduces them.</p>
        </div>
      </div>

      {/* Summary */}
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

      {/* Stock table */}
      {products.length > 0 ? (
        <div className="overflow-hidden rounded-3xl border-2 bg-card shadow-chunky">
          <div className="hidden items-center gap-3 border-b bg-secondary/60 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground sm:flex">
            <div className="size-11 shrink-0" aria-hidden="true" />
            <p className="min-w-0 flex-1">Product</p>
            <p className="w-24 shrink-0 text-right">Price</p>
            <p className="w-44 shrink-0 text-center">In stock</p>
            <p className="w-24 shrink-0" />
          </div>
          <div className="divide-y">
            {products.map((p) => {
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
                  <div className="w-24 shrink-0 text-right">
                    {out ? (
                      <Badge className="rounded-full bg-destructive/15 text-destructive">Sold out</Badge>
                    ) : low ? (
                      <Badge className="rounded-full bg-marigold text-marigold-foreground dark:bg-marigold/20 dark:text-marigold">Low</Badge>
                    ) : (
                      <Badge variant="outline" className="rounded-full text-canopy border-transparent bg-canopy/10 dark:text-canopy">In stock</Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border-2 border-dashed py-12 text-center">
          <Boxes className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">No products yet — add them in the shop builder.</p>
        </div>
      )}
    </div>
  );
}
