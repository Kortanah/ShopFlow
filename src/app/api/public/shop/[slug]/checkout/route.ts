import { db } from "@/lib/db";
import { jsonError } from "@/lib/auth";
import { gatewayPreset } from "@/lib/gateways";
import { getPlatformSettings } from "@/lib/platform-settings";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** What the mini shop needs to offer the in-app checkout (no secrets). */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [shop, active, platform] = await Promise.all([
    db.shop.findUnique({ where: { slug }, select: { name: true, currency: true, published: true, usePlatformPayments: true } }),
    db.gatewayConfig.findFirst({ where: { kind: "payment", isActive: true } }),
    getPlatformSettings(),
  ]);
  if (!shop || !shop.published) return jsonError("Shop not found", 404);

  const platformPayments = Boolean(shop.usePlatformPayments) && Boolean(active);
  return Response.json({
    shopName: shop.name,
    currency: shop.currency,
    siteOrdersEnabled: platform.siteOrdersEnabled,
    payment: platformPayments
      ? {
          kind: "platform" as const,
          providerLabel: active!.label || gatewayPreset("payment", active!.provider)?.label || active!.provider,
          feePercent: active!.feePercent ?? null,
        }
      : { kind: "direct" as const, providerLabel: null, feePercent: null },
  });
}
