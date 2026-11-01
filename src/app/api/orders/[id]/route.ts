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
  const updated = await db.order.update({ where: { id }, data: { status } });
  return Response.json({ order: updated });
}
