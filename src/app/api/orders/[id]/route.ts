import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const ALLOWED = ["new", "confirmed", "fulfilled", "cancelled"];

export async function PATCH(req: Request, { params }: Params) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const status = String(body?.status ?? "");
  if (!ALLOWED.includes(status)) return jsonError("Invalid status.");

  const order = await db.order.findFirst({ where: { id, shopId: ctx.shop.id } });
  if (!order) return jsonError("Order not found.", 404);

  const updated = await db.$transaction(async (tx) => {
    const saved = await tx.order.update({ where: { id }, data: { status } });
    // POS behaviour: cancelling an order puts its quantities back into stock — exactly once.
    if (status === "cancelled" && !order.stockRestored) {
      try {
        const items = JSON.parse(order.items) as { productId?: string; qty?: number }[];
        for (const it of items) {
          if (!it?.productId) continue;
          await tx.product.updateMany({
            where: { id: it.productId, shopId: ctx.shop.id },
            data: { stock: { increment: Math.max(1, Number(it.qty) || 1) } },
          });
        }
      } catch {
        /* malformed items — skip restock, still cancel */
      }
      return tx.order.update({ where: { id }, data: { stockRestored: true } });
    }
    return saved;
  });
  return Response.json({ order: updated });
}
