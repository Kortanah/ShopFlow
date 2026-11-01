import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const orders = await db.order.findMany({
    where: { shopId: ctx.shop.id },
    orderBy: { createdAt: "desc" },
    include: { conversation: { select: { id: true, customerName: true, channel: true } } },
  });
  return Response.json({ orders });
}
