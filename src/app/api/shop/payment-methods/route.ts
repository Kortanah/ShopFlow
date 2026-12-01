import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads/writes session/DB — never cache.
export const dynamic = "force-dynamic";

/** Which payment methods the shop offers at checkout and to the AI agent. */
export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const shop = await db.shop.findUnique({
    where: { id: ctx.shop.id },
    select: { allowPayOnDelivery: true, allowPayOnline: true },
  });
  if (!shop) return jsonError("Shop not found.", 404);
  return Response.json({ payOnDelivery: shop.allowPayOnDelivery, payOnline: shop.allowPayOnline });
}

export async function PUT(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  const payOnDelivery = Boolean(body?.payOnDelivery);
  const payOnline = Boolean(body?.payOnline);
  const shop = await db.shop.update({
    where: { id: ctx.shop.id },
    data: { allowPayOnDelivery: payOnDelivery, allowPayOnline: payOnline },
    select: { allowPayOnDelivery: true, allowPayOnline: true },
  });
  return Response.json({ payOnDelivery: shop.allowPayOnDelivery, payOnline: shop.allowPayOnline });
}
