import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Raw platform data the admin can inspect and (where sensible) modify:
 * products, orders and conversations across every shop.
 */
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);

  const [products, orders, conversations] = await Promise.all([
    db.product.findMany({
      orderBy: { createdAt: "desc" },
      take: 60,
      select: { id: true, name: true, price: true, stock: true, active: true, createdAt: true, shop: { select: { name: true, slug: true } } },
    }),
    db.order.findMany({
      orderBy: { createdAt: "desc" },
      take: 60,
      select: { id: true, customerName: true, total: true, status: true, source: true, createdAt: true, shop: { select: { name: true, slug: true } } },
    }),
    db.conversation.findMany({
      orderBy: { lastMessageAt: "desc" },
      take: 60,
      select: { id: true, customerName: true, customerPhone: true, status: true, channel: true, lastMessageAt: true, shop: { select: { name: true, slug: true } } },
    }),
  ]);

  return Response.json({ products, orders, conversations });
}
