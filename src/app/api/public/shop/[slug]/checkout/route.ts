import { db } from "@/lib/db";
import { jsonError } from "@/lib/auth";
import { gatewayPreset } from "@/lib/gateways";
import { getPlatformSettings } from "@/lib/platform-settings";
import { resolvePaystackKeys } from "@/lib/pay";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** What the mini shop needs to offer the in-app checkout (no secrets). */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [shop, active, platform] = await Promise.all([
    db.shop.findUnique({ where: { slug }, select: { id: true, name: true, currency: true, published: true, usePlatformPayments: true, country: true, allowPayOnDelivery: true, allowPayOnline: true } }),
    db.gatewayConfig.findFirst({ where: { kind: "payment", isActive: true } }),
    getPlatformSettings(),
  ]);
  if (!shop || !shop.published) return jsonError("Shop not found", 404);

  const paystack = await resolvePaystackKeys(shop.id, shop.usePlatformPayments);
  const platformPayments = Boolean(shop.usePlatformPayments) && Boolean(active);
  return Response.json({
    shopName: shop.name,
    currency: shop.currency,
    country: shop.country,
    siteOrdersEnabled: platform.siteOrdersEnabled,
    payment: {
      payOnDelivery: shop.allowPayOnDelivery,
      payOnline: shop.allowPayOnline,
      kind: (platformPayments ? "platform" : "direct") as "platform" | "direct",
      providerLabel: paystack ? "Paystack" : platformPayments ? active!.label || gatewayPreset("payment", active!.provider)?.label || active!.provider : null,
      feePercent: active?.feePercent ?? null,
      paystackAvailable: Boolean(paystack),
    },
  });
}
