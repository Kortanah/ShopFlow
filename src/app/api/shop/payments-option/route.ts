import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { gatewayPreset } from "@/lib/gateways";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Shop-side platform payments: the shop can opt in to letting the platform's
 * (admin-configured) payment gateway collect money on its behalf, for a fee.
 * Read-only for configuration — the opt-in flag lives on the shop.
 */
async function payload(shopId: string) {
  const [shop, active] = await Promise.all([
    db.shop.findUnique({ where: { id: shopId }, select: { usePlatformPayments: true, currency: true } }),
    db.gatewayConfig.findFirst({ where: { kind: "payment", isActive: true } }),
  ]);
  return {
    available: Boolean(active),
    optedIn: Boolean(shop?.usePlatformPayments) && Boolean(active),
    providerLabel: active
      ? active.label || gatewayPreset("payment", active.provider)?.label || (active.provider === "custom" ? "Custom gateway" : active.provider)
      : null,
    feePercent: active?.feePercent ?? null,
    currency: shop?.currency ?? "USD",
  };
}

export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  return Response.json(await payload(ctx.shop.id));
}

/** Toggle the shop's use of platform-managed payments. */
export async function PUT(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  if (!body || typeof body.optedIn !== "boolean") return jsonError("Body must be { optedIn: boolean }.");

  const active = await db.gatewayConfig.findFirst({ where: { kind: "payment", isActive: true } });
  if (body.optedIn && !active) {
    return jsonError("Platform payments are not available yet — the admin has not activated a payment gateway.", 409);
  }
  await db.shop.update({ where: { id: ctx.shop.id }, data: { usePlatformPayments: body.optedIn } });
  return Response.json(await payload(ctx.shop.id));
}
