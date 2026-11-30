import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { platformFee } from "@/lib/paystack";

/**
 * Which Paystack secret charges this shop's customers?
 *  1. The shop opted into platform payments and the platform's active payment
 *     gateway is Paystack → platform-collected (ledger + withdrawals).
 *  2. Otherwise the shop's own saved Paystack secret → direct, money never
 *     touches the platform.
 *  null = no Paystack available — only payment on delivery can be offered.
 */
export async function resolvePaystackKeys(shopId: string, usePlatformPayments: boolean): Promise<{
  scope: "platform" | "shop";
  secretKey: string;
  publicKey: string;
  feePercent: number;
} | null> {
  if (usePlatformPayments) {
    const active = await db.gatewayConfig.findFirst({ where: { kind: "payment", isActive: true } });
    if (active?.provider === "paystack") {
      const plain = await decryptSecret(active.credentials || null);
      if (plain) {
        try {
          const creds = JSON.parse(plain) as Record<string, string>;
          if (creds.secretKey) {
            return {
              scope: "platform",
              secretKey: creds.secretKey,
              publicKey: creds.publicKey ?? "",
              feePercent: active.feePercent ?? 0,
            };
          }
        } catch {
          // corrupt vault row — fall through to the shop's own keys
        }
      }
    }
  }

  const row = await db.shop.findUnique({ where: { id: shopId }, select: { paystackSecret: true, paystackPublic: true } });
  const secret = await decryptSecret(row?.paystackSecret || null);
  if (secret) {
    return { scope: "shop", secretKey: secret, publicKey: row?.paystackPublic ?? "", feePercent: 0 };
  }
  return null;
}

/**
 * Confirm a paid order exactly once: flip paymentStatus to paid, stamp paidAt,
 * and — when the platform collected the money — write the ledger entries that
 * put the shop's earnings (minus the platform fee) on their balance.
 * Shop-collected payments are recorded on the order only; money never enters
 * the platform ledger.
 */
export async function fulfillPaidOrder(orderId: string, paidAt: Date): Promise<{ paid: boolean; scope: "platform" | "shop" | null }> {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: orderId, deletedAt: null },
      select: { id: true, shopId: true, total: true, paymentStatus: true, paymentMethod: true, paystackRef: true, shop: { select: { usePlatformPayments: true, currency: true } } },
    });
    if (!order) return { paid: false, scope: null };
    if (order.paymentStatus === "paid") return { paid: true, scope: order.paymentMethod?.startsWith("paystack:platform") ? "platform" : "shop" };

    const platformCollected = order.paymentMethod === "paystack:platform";
    await tx.order.update({ where: { id: order.id }, data: { paymentStatus: "paid", paidAt } });

    if (platformCollected) {
      const active = await tx.gatewayConfig.findFirst({ where: { kind: "payment", isActive: true } });
      const fee = platformFee(order.total, active?.feePercent ?? null);
      await tx.ledgerEntry.createMany({
        data: [
          { shopId: order.shopId, orderId: order.id, type: "sale", amount: order.total, currency: order.shop.currency, note: `Order ${order.id.slice(-6).toUpperCase()} paid via Paystack` },
          ...(fee > 0 ? [{ shopId: order.shopId, orderId: order.id, type: "fee", amount: -fee, currency: order.shop.currency, note: `Platform fee ${active?.feePercent}%` }] : []),
        ],
      });
    }
    return { paid: true, scope: platformCollected ? "platform" : "shop" };
  });
}

/** Find a pay-now order by its Paystack reference. */
export async function orderByReference(reference: string) {
  return db.order.findFirst({
    where: { paystackRef: reference, deletedAt: null },
    select: {
      id: true,
      shopId: true,
      total: true,
      paymentStatus: true,
      paymentMethod: true,
      paystackRef: true,
      shop: { select: { id: true, name: true, currency: true, slug: true, usePlatformPayments: true } },
    },
  });
}
