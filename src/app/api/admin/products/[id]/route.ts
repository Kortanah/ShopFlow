import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Admin edit on a single product: price, stock, active flag. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");

  const data: Record<string, unknown> = {};
  if (body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) return jsonError("Price must be a number ≥ 0.");
    data.price = Math.round(price * 100) / 100;
  }
  if (body.stock !== undefined) {
    const stock = Number(body.stock);
    if (!Number.isInteger(stock) || stock < 0) return jsonError("Stock must be a whole number ≥ 0.");
    data.stock = stock;
  }
  if (typeof body.active === "boolean") data.active = body.active;
  if (!Object.keys(data).length) return jsonError("Nothing to update — send price, stock or active.");

  const existing = await db.product.findUnique({ where: { id }, select: { id: true } });
  if (!existing) return jsonError("Product not found.", 404);
  const product = await db.product.update({ where: { id }, data });
  return Response.json({ ok: true, product });
}
