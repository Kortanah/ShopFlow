import { db } from "@/lib/db";
import { requireAdmin, requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Bell feed: platform admins see admin notifications, shop users see their shop's. */
async function scopeFor() {
  const admin = await requireAdmin();
  if (admin) return { audience: "admin" };
  const ctx = await requireShopContext();
  if (!ctx) return null;
  return { audience: "shop", shopId: ctx.shop.id };
}

export async function GET() {
  const where = await scopeFor();
  if (!where) return jsonError("Sign in first.", 401);
  const [items, unread] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: 20 }),
    db.notification.count({ where: { ...where, readAt: null } }),
  ]);
  return Response.json({
    unread,
    items: items.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, href: n.href, read: Boolean(n.readAt), createdAt: n.createdAt })),
  });
}

/** Mark everything visible to this viewer as read. */
export async function POST() {
  const where = await scopeFor();
  if (!where) return jsonError("Sign in first.", 401);
  await db.notification.updateMany({ where: { ...where, readAt: null }, data: { readAt: new Date() } });
  return Response.json({ ok: true });
}
