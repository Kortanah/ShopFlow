import { db } from "@/lib/db";

export type NotificationKind = "order_placed" | "order_paid" | "withdrawal_requested" | "ai_error" | "payment_failed";

/**
 * Store an in-app notification for the bell (admins: audience "admin";
 * a shop's owners: audience "shop" + shopId). Best-effort — a notification
 * failure must never break the money or the chat.
 */
export async function notify(n: { audience: "admin" | "shop"; shopId?: string; kind: NotificationKind; title: string; body?: string; href?: string }) {
  try {
    await db.notification.create({
      data: {
        audience: n.audience,
        shopId: n.shopId ?? null,
        kind: n.kind,
        title: n.title.slice(0, 160),
        body: n.body?.slice(0, 500) ?? null,
        href: n.href ?? null,
      },
    });
  } catch (err) {
    console.error("[notify] could not store notification", err);
  }
}
