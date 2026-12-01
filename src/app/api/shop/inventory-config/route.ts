import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { getPlatformSettings } from "@/lib/platform-settings";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Shop-facing platform thresholds + POS-style sold counts (safe values only — no secrets). */
export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const [platform, orders] = await Promise.all([
    getPlatformSettings(),
    db.order.findMany({ where: { shopId: ctx.shop.id, status: { not: "cancelled" } }, select: { items: true } }),
  ]);
  // How many of each product orders actually asked for — the orders ↔ inventory link.
  const soldByProduct: Record<string, number> = {};
  for (const o of orders) {
    try {
      const items = JSON.parse(o.items) as { productId?: string; qty?: number }[];
      for (const it of items) {
        if (it?.productId) soldByProduct[it.productId] = (soldByProduct[it.productId] ?? 0) + Math.max(1, Number(it.qty) || 1);
      }
    } catch {
      /* malformed items row — skip it */
    }
  }
  return Response.json({ ...platform, soldByProduct });
}
