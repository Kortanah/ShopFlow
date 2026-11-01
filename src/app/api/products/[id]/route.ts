import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");

  const existing = await db.product.findFirst({ where: { id, shopId: ctx.shop.id } });
  if (!existing) return jsonError("Product not found.", 404);

  const data: Record<string, unknown> = {};
  if (body.name !== undefined) data.name = String(body.name);
  if (body.description !== undefined) data.description = String(body.description);
  if (body.category !== undefined) data.category = String(body.category);
  if (body.imageUrl !== undefined) data.imageUrl = String(body.imageUrl);
  if (body.price !== undefined) data.price = Math.max(0, Number(body.price) || 0);
  if (body.stock !== undefined) data.stock = Math.max(0, Number(body.stock) || 0);
  if (typeof body.active === "boolean") data.active = body.active;

  const product = await db.product.update({ where: { id }, data });
  return Response.json({ product });
}

export async function DELETE(_req: Request, { params }: Params) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const { id } = await params;
  const existing = await db.product.findFirst({ where: { id, shopId: ctx.shop.id } });
  if (!existing) return jsonError("Product not found.", 404);
  await db.product.delete({ where: { id } });
  return Response.json({ ok: true });
}
