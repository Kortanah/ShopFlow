import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const products = await db.product.findMany({ where: { shopId: ctx.shop.id }, orderBy: { sortOrder: "asc" } });
  return Response.json({ products });
}

export async function POST(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  const name = String(body?.name ?? "").trim();
  if (!name) return jsonError("Product name is required.");
  const count = await db.product.count({ where: { shopId: ctx.shop.id } });
  const product = await db.product.create({
    data: {
      shopId: ctx.shop.id,
      name,
      price: Math.max(0, Number(body?.price ?? 0) || 0),
      description: body?.description ? String(body.description) : null,
      imageUrl: body?.imageUrl ? String(body.imageUrl) : null,
      category: body?.category ? String(body.category) : null,
      stock: Math.max(0, Number(body?.stock ?? 20) || 0),
      sortOrder: count,
    },
  });
  return Response.json({ product });
}
