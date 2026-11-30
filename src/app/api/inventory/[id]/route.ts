import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Owner-only stock adjustment for one product (inventory view). */
export async function PATCH(req: Request, { params }: Params) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body || body.stock === undefined) return jsonError("Body must be { stock: number }.");

  const stock = Math.floor(Number(body.stock));
  if (!Number.isFinite(stock) || stock < 0 || stock > 1_000_000) return jsonError("Stock must be a whole number from 0 up.");

  const existing = await db.product.findFirst({ where: { id, shopId: ctx.shop.id } });
  if (!existing) return jsonError("Product not found.", 404);

  const product = await db.product.update({ where: { id }, data: { stock } });
  return Response.json({ product: { id: product.id, stock: product.stock } });
}

/** Optional: adjust by a delta (e.g. delivery received). */
export async function POST(req: Request, { params }: Params) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const delta = Math.floor(Number(body?.delta ?? 0));
  if (!Number.isFinite(delta) || delta === 0) return jsonError("Body must be { delta: number }.");

  const existing = await db.product.findFirst({ where: { id, shopId: ctx.shop.id } });
  if (!existing) return jsonError("Product not found.", 404);

  const product = await db.product.update({
    where: { id },
    data: { stock: Math.max(0, existing.stock + delta) },
  });
  return Response.json({ product: { id: product.id, stock: product.stock } });
}
