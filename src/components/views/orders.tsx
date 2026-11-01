"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyOrders } from "@/components/brand";
import { api, money, timeAgo } from "@/lib/client";
import { toast } from "sonner";
import { ChevronDown, MapPin, Package, RefreshCw } from "lucide-react";
import { OrderBadge } from "@/components/views/dashboard";
import { useSession } from "@/components/session";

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
  conversation?: { id: string; customerName: string; channel: string } | null;
};

const COLUMNS = [
  { key: "new", label: "New", hint: "just captured" },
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

export function OrdersView() {
  const { shop } = useSession();
  const [orders, setOrders] = useState<Order[] | null>(null);

  async function load() {
    try {
      const res = await api.get<{ orders: Order[] }>("/api/orders");
      setOrders(res.orders);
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
    } catch {
      toast.error("Could not update the order");
    }
  }

  const parseItems = (raw: string): { name: string; qty: number; price: number }[] => {
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  };

  const counts = Object.fromEntries(COLUMNS.map((c) => [c.key, orders?.filter((o) => o.status === c.key).length ?? 0]));

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-bold">Order board</h2>
          <p className="text-sm text-muted-foreground">Captured from WhatsApp chats and your mini shop.</p>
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
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {COLUMNS.map((c) => (
              <div key={c.key} className="rounded-2xl border-2 bg-card px-4 py-3 shadow-chunky">
                <p className="font-heading text-xl font-bold">{counts[c.key]}</p>
                <p className="text-xs font-semibold text-muted-foreground">{c.label} · {c.hint}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-4">
            {COLUMNS.map((col) => (
              <div key={col.key} className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <p className="text-sm font-bold">{col.label}</p>
                  <Badge variant="outline" className="rounded-full">{counts[col.key]}</Badge>
                </div>
                {orders.filter((o) => o.status === col.key).map((o) => {
                  const items = parseItems(o.items);
                  return (
                    <Card key={o.id} className="rounded-2xl border-2 shadow-chunky">
                      <CardContent className="space-y-2.5 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold">{o.customerName}</p>
                            <p className="flex items-center gap-1 text-xs text-muted-foreground">
                              {o.customerPhone && <>{o.customerPhone} · </>}
                              {timeAgo(o.createdAt)}
                            </p>
                          </div>
                          <OrderBadge status={o.status} />
                        </div>
                        <ul className="space-y-1 border-t pt-2.5 text-xs text-muted-foreground">
                          {items.map((it, i) => (
                            <li key={i} className="flex justify-between gap-2">
                              <span>{it.qty}× {it.name}</span>
                              <span>{money(it.price * it.qty, shop?.currency)}</span>
                            </li>
                          ))}
                        </ul>
                        <div className="flex items-center justify-between border-t pt-2.5">
                          <p className="font-heading text-base font-bold">{money(o.total, shop?.currency)}</p>
                          <div className="flex items-center gap-1.5">
                            <Badge variant="outline" className="gap-1 rounded-full text-[10px]">
                              <MapPin className="size-2.5" /> {o.source === "chat" ? "WhatsApp" : "Mini shop"}
                            </Badge>
                            {NEXT[o.status].length > 0 && (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="outline" size="sm" className="h-7 gap-1 bg-card px-2 text-xs">
                                    Move <ChevronDown className="size-3" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  {NEXT[o.status].map((s) => (
                                    <DropdownMenuItem key={s} onClick={() => setStatus(o.id, s)}>
                                      Mark as {COLUMNS.find((c) => c.key === s)?.label}
                                    </DropdownMenuItem>
                                  ))}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
                {orders.filter((o) => o.status === col.key).length === 0 && (
                  <div className="rounded-2xl border-2 border-dashed px-4 py-8 text-center text-xs text-muted-foreground">Nothing here</div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
