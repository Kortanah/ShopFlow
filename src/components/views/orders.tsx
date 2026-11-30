"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyOrders } from "@/components/brand";
import { api, money, timeAgo } from "@/lib/client";
import { navigate } from "@/lib/router";
import { toast } from "sonner";
import { ChevronRight, MessageCircle, Package, RefreshCw, Search, Send, ShoppingBag, Store } from "lucide-react";
import { OrderBadge } from "@/components/views/dashboard";
import { useSession } from "@/components/session";

type OrderItem = { productId?: string; name: string; qty: number; price: number };
type Order = {
  id: string;
  customerName: string;
  customerPhone: string | null;
  items: string;
  total: number;
  status: string;
  source: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  conversation?: { id: string; customerName: string; channel: string } | null;
  paymentStatus: string; // unpaid | processing | paid | failed
  deliveryMode: string; // none | delivery | paynow
};

const COLUMNS = [
  { key: "new", label: "Placed", hint: "order placed — not confirmed yet" },
  { key: "confirmed", label: "Confirmed", hint: "order locked in" },
  { key: "fulfilled", label: "Fulfilled", hint: "picked up / delivered" },
  { key: "cancelled", label: "Cancelled", hint: "no longer needed" },
];
const NEXT: Record<string, string[]> = {
  new: ["confirmed", "cancelled"],
  confirmed: ["fulfilled", "cancelled"],
  fulfilled: [],
  cancelled: ["new"],
};

function paymentBadge(o: Order) {
  if (o.paymentStatus === "paid") return { label: "Paid · Paystack", cls: "bg-canopy/10 text-canopy border-transparent dark:text-canopy" };
  if (o.paymentStatus === "processing" && o.deliveryMode === "paynow") return { label: "Paying via Paystack", cls: "bg-marigold/20 text-marigold-foreground border-transparent dark:text-marigold dark:bg-marigold/15" };
  if (o.deliveryMode === "delivery") return { label: "Pay on delivery", cls: "bg-secondary text-secondary-foreground border-transparent" };
  return null;
}

function sourceBadge(o: Order) {
  if (o.source === "site") {
    return (
      <Badge variant="outline" className="gap-1 rounded-full text-[11px]">
        <Store className="size-3" /> Mini shop
      </Badge>
    );
  }
  const channel = o.conversation?.channel;
  if (channel === "telegram") {
    return (
      <Badge variant="outline" className="gap-1 rounded-full text-[11px]">
        <Send className="size-3" /> Telegram
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="gap-1 rounded-full text-[11px]">
      <MessageCircle className="size-3" /> WhatsApp
    </Badge>
  );
}

export function OrdersView() {
  const { shop } = useSession();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState<Order | null>(null);

  async function load() {
    try {
      const res = await api.get<{ orders: Order[] }>("/api/orders");
      setOrders(res.orders);
      setSelected((cur) => (cur ? res.orders.find((o) => o.id === cur.id) ?? cur : cur));
    } catch {
      toast.error("Could not load orders");
      setOrders([]);
    }
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, []);

  async function setStatus(id: string, status: string) {
    try {
      await api.patch(`/api/orders/${id}`, { status });
      await load();
      toast.success(`Order marked as ${COLUMNS.find((c) => c.key === status)?.label.toLowerCase()}`);
    } catch {
      toast.error("Could not update the order");
    }
  }

  const parseItems = (raw: string): OrderItem[] => {
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  };

  const counts = Object.fromEntries(COLUMNS.map((c) => [c.key, orders?.filter((o) => o.status === c.key).length ?? 0]));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (orders ?? []).filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (!q) return true;
      const items = parseItems(o.items).map((i) => i.name).join(" ");
      return (
        o.customerName.toLowerCase().includes(q) ||
        (o.customerPhone ?? "").toLowerCase().includes(q) ||
        items.toLowerCase().includes(q) ||
        o.id.toLowerCase().includes(q)
      );
    });
  }, [orders, query, statusFilter]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-bold">Order board</h2>
          <p className="text-sm text-muted-foreground">Captured from WhatsApp, Telegram and your mini shop. Click a row for the full order.</p>
        </div>
        <Button variant="outline" size="sm" className="gap-2 bg-card" onClick={load}>
          <RefreshCw className="size-3.5" /> Refresh
        </Button>
      </div>

      {orders === null ? (
        <div className="grid h-40 place-items-center rounded-2xl border-2 bg-card">
          <Package className="size-6 animate-pulse text-muted-foreground" />
        </div>
      ) : orders.length === 0 ? (
        <Card className="rounded-3xl border-2 shadow-chunky">
          <CardContent className="py-12 text-center">
            <EmptyOrders className="mx-auto w-48" />
            <p className="mt-3 font-heading text-lg font-bold">No orders yet</p>
            <p className="mt-1 text-sm text-muted-foreground">When the agent takes an order in chat, it lands here.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Summary counters */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {COLUMNS.map((c) => (
              <button
                key={c.key}
                onClick={() => setStatusFilter(statusFilter === c.key ? "all" : c.key)}
                className={`rounded-2xl border-2 bg-card px-4 py-3 text-left shadow-chunky transition-colors ${
                  statusFilter === c.key ? "border-canopy" : ""
                }`}
              >
                <p className="font-heading text-xl font-bold">{counts[c.key]}</p>
                <p className="text-xs font-semibold text-muted-foreground">{c.label} · {c.hint}</p>
              </button>
            ))}
          </div>

          {/* Orders table */}
          <div className="overflow-hidden rounded-3xl border-2 bg-card shadow-chunky">
            <div className="flex flex-wrap items-center gap-3 border-b bg-card px-4 py-3">
              <div className="relative min-w-52 flex-1">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search customer, product, order…" className="pl-9" aria-label="Search orders" />
              </div>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {["all", ...COLUMNS.map((c) => c.key)].map((f) => (
                  <button
                    key={f}
                    onClick={() => setStatusFilter(f)}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      statusFilter === f ? "bg-canopy text-canopy-foreground" : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {f === "all" ? "All" : COLUMNS.find((c) => c.key === f)?.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <Table className="[&_td]:px-1.5 [&_th]:px-1.5 sm:[&_td]:px-2 sm:[&_th]:px-2">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-2 sm:pl-5">Order</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead className="hidden pl-2 sm:table-cell sm:pl-5">Items</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="hidden md:table-cell">Via</TableHead>
                    <TableHead className="hidden xs:table-cell">Status</TableHead>
                    <TableHead className="hidden md:table-cell">Placed</TableHead>
                    <TableHead className="pr-2 text-right sm:pr-5" aria-label="Open details" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((o) => {
                    const items = parseItems(o.items);
                    const qty = items.reduce((s, i) => s + i.qty, 0);
                    return (
                      <TableRow
                        key={o.id}
                        onClick={() => setSelected(o)}
                        className="cursor-pointer"
                      >
                        <TableCell className="pl-2 sm:pl-5">
                          <span className="font-mono text-xs font-bold">#{o.id.slice(-6).toUpperCase()}</span>
                          {o.note && <span className="mt-0.5 hidden max-w-36 truncate text-[11px] text-muted-foreground sm:block">{o.note}</span>}
                          <span className="mt-0.5 block whitespace-nowrap text-[11px] text-muted-foreground md:hidden">{timeAgo(o.createdAt)}</span>
                        </TableCell>
                        <TableCell>
                          <span className="block max-w-[6.5rem] truncate text-sm font-semibold sm:max-w-none">{o.customerName}</span>
                          {o.customerPhone && <span className="hidden text-xs text-muted-foreground sm:block">{o.customerPhone}</span>}
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <span className="text-sm">
                            {qty} item{qty === 1 ? "" : "s"} ·{" "}
                            <span className="text-muted-foreground">
                              {items
                                .slice(0, 2)
                                .map((i) => `${i.qty}× ${i.name}`)
                                .join(", ")}
                              {items.length > 2 ? ` +${items.length - 2} more` : ""}
                            </span>
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right font-heading font-bold">{money(o.total, shop?.currency)}</TableCell>
                        <TableCell className="hidden md:table-cell">{sourceBadge(o)}</TableCell>
                        <TableCell className="hidden xs:table-cell"><OrderBadge status={o.status} /></TableCell>
                        <TableCell className="hidden lg:table-cell">
                          {(() => {
                            const pb = paymentBadge(o);
                            return pb ? <Badge variant="outline" className={`rounded-full text-[11px] ${pb.cls}`}>{pb.label}</Badge> : null;
                          })()}
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground md:table-cell">{timeAgo(o.createdAt)}</TableCell>
                        <TableCell className="pr-2 text-right sm:pr-5">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-9 sm:size-8"
                            aria-label={`Open order #${o.id.slice(-6).toUpperCase()}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelected(o);
                            }}
                          >
                            <ChevronRight className="size-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {filtered.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                        <ShoppingBag className="mx-auto mb-2 size-5 opacity-50" />
                        No orders match this view.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </>
      )}

      {/* Order detail sheet — slides in from the right */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto p-0 sm:max-w-md">
          {selected && (
            <>
              <SheetHeader className="space-y-1 border-b p-5">
                <div className="flex items-center justify-between">
                  <SheetDescription className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Order details</SheetDescription>
                  <OrderBadge status={selected.status} />
                </div>
                <SheetTitle className="font-heading text-2xl font-bold">
                  #{selected.id.slice(-6).toUpperCase()}
                </SheetTitle>
                <p className="text-xs text-muted-foreground">Placed {new Date(selected.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</p>
              </SheetHeader>

              <div className="space-y-5 p-5">
                {/* Customer */}
                <section className="rounded-2xl border-2 bg-background p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Customer</p>
                  <p className="mt-1.5 text-sm font-bold">{selected.customerName}</p>
                  {selected.customerPhone && <p className="text-sm text-muted-foreground">{selected.customerPhone}</p>}
                  <div className="mt-2.5 flex items-center gap-2">
                    {sourceBadge(selected)}
                    {selected.conversation && (
                      <Button variant="outline" size="sm" className="h-7 gap-1 bg-card px-2 text-xs" onClick={() => navigate("/app/inbox")}>
                        Open chat
                      </Button>
                    )}
                  </div>
                </section>

                {/* Items */}
                <section className="rounded-2xl border-2 bg-background p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Items</p>
                  <ul className="mt-2 space-y-2">
                    {parseItems(selected.items).map((it, i) => (
                      <li key={i} className="flex items-baseline justify-between gap-3 text-sm">
                        <span>
                          <span className="font-bold">{it.qty}×</span> {it.name}
                        </span>
                        <span className="shrink-0 font-semibold">{money(it.price * it.qty, shop?.currency)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex items-center justify-between border-t pt-3">
                    <span className="text-sm text-muted-foreground">Total</span>
                    <span className="font-heading text-xl font-bold">{money(selected.total, shop?.currency)}</span>
                  </div>
                  {selected.note && (
                    <p className="mt-3 rounded-xl bg-secondary px-3 py-2 text-xs leading-relaxed text-secondary-foreground">
                      <span className="font-bold">Note:</span> {selected.note}
                    </p>
                  )}
                </section>

                {/* Status workflow */}
                <section className="rounded-2xl border-2 bg-background p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Move this order</p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {NEXT[selected.status].length > 0 ? (
                      NEXT[selected.status].map((s) => (
                        <Button
                          key={s}
                          size="sm"
                          variant={s === "cancelled" ? "outline" : "default"}
                          className={s === "cancelled" ? "bg-card" : "bg-canopy text-canopy-foreground hover:bg-canopy/90"}
                          onClick={() => setStatus(selected.id, s)}
                        >
                          Mark as {COLUMNS.find((c) => c.key === s)?.label}
                        </Button>
                      ))
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {selected.status === "fulfilled" ? "This order is complete. 🎉" : "Cancelled — you can move it back to New if the customer returns."}
                      </p>
                    )}
                  </div>
                  <p className="mt-3 text-[11px] text-muted-foreground">
                    Last updated {timeAgo(selected.updatedAt)}
                  </p>
                </section>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
