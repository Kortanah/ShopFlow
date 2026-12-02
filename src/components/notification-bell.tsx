"use client";

import { useCallback, useEffect, useState } from "react";
import { Banknote, Bell, ClipboardList, TriangleAlert, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api, timeAgo } from "@/lib/client";
import { navigate } from "@/lib/router";

type NotificationItem = { id: string; kind: string; title: string; body: string | null; href: string | null; read: boolean; createdAt: string };

const KIND_ICONS: Record<string, typeof Banknote> = {
  order_paid: Banknote,
  order_placed: ClipboardList,
  withdrawal_requested: Wallet,
  ai_error: TriangleAlert,
  payment_failed: TriangleAlert,
};

/**
 * The bell at the top of the admin and owner apps. The API decides what this
 * viewer gets: platform notifications for admins, their shop's for owners.
 */
export function NotificationBell() {
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ unread: number; items: NotificationItem[] }>("/api/notifications");
      setItems(res.items);
      setUnread(res.unread);
    } catch {
      /* signed out or offline — keep the bell quiet */
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- poll once on mount, then on an interval
    void load();
    const t = window.setInterval(load, 20_000);
    return () => window.clearInterval(t);
  }, [load]);

  async function markAll() {
    try {
      await api.post("/api/notifications", {});
      await load();
    } catch {
      /* ignore */
    }
  }

  function follow(n: NotificationItem) {
    if (n.href) navigate(n.href);
    setOpen(false);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) void load();
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" className="relative size-9 shrink-0 bg-card" aria-label={`Notifications${unread ? ` — ${unread} unread` : ""}`}>
          <Bell className="size-4" />
          {unread > 0 && (
            <span className="absolute -right-1.5 -top-1.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-4 text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 rounded-2xl border-2 p-0 shadow-lift">
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <p className="font-heading text-sm font-bold">Notifications</p>
          {unread > 0 && (
            <button onClick={markAll} className="text-xs font-semibold text-canopy hover:underline">
              Mark all read
            </button>
          )}
        </div>
        <div className="thin-scroll max-h-96 overflow-y-auto p-1.5">
          {items === null ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
          ) : items.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Nothing yet — you&apos;re all caught up.</p>
          ) : (
            items.map((n) => {
              const Icon = KIND_ICONS[n.kind] ?? Bell;
              return (
                <button
                  key={n.id}
                  onClick={() => follow(n)}
                  className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-muted ${n.read ? "" : "bg-canopy/5"}`}
                >
                  <span className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg ${n.kind === "ai_error" ? "bg-destructive/10 text-destructive" : "bg-canopy/10 text-canopy"}`}>
                    <Icon className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold leading-snug">{n.title}</span>
                    {n.body && <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{n.body}</span>}
                    <span className="mt-1 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                      {timeAgo(n.createdAt)}
                      {!n.read && <span className="inline-block size-1.5 rounded-full bg-canopy" aria-label="unread" />}
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
