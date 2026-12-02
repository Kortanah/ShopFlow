import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { platformFee } from "@/lib/paystack";
import { isCollectable, PROVIDER_LABEL, type CollectableProvider } from "@/lib/collectors";
import { notify } from "@/lib/notify";

/**
 * Which gateway secret charges this shop's customers, in priority order:
 *  1. The shop opted into platform payments and the platform has an active
 *     payment gateway → platform-collected (ledger + withdrawals).
 *  2. The shop's own connected gateway (ShopGateway rows, encrypted vault) →
 *     direct, money never touches the platform.
 *  3. Legacy fallback: the shop's saved Paystack secret columns.
 * null = no gateway available — only payment on delivery can be offered.
 */
export type ResolvedGateway = {
  scope: "platform" | "shop";
  provider: CollectableProvider;
  label: string;
  creds: Record<string, string>;
  feePercent: number;
};

async function credsFromVault(stored: string | null | undefined): Promise<Record<string, string> | null> {
  const plain = await decryptSecret(stored || null);
  if (!plain) return null;
  try {
    const creds = JSON.parse(plain) as Record<string, string>;
    return creds.secretKey ? creds : null;
  } catch {
    return null; // corrupt vault row — treat as absent
  }
}

export async function resolveCollectionGateway(
  shopId: string,
  usePlatformPayments: boolean,
  pin?: { provider?: string; scope?: "platform" | "shop" },
): Promise<ResolvedGateway | null> {
  // 1. platform-collected
  if (usePlatformPayments && pin?.scope !== "shop") {
    const active = await db.gatewayConfig.findFirst({ where: { kind: "payment", isActive: true } });
    if (active && isCollectable(active.provider) && (!pin?.provider || pin.provider === active.provider)) {
      const creds = await credsFromVault(active.credentials);
      if (creds) {
        return {
          scope: "platform",
          provider: active.provider,
          label: PROVIDER_LABEL[active.provider],
          creds,
          feePercent: active.feePercent ?? 0,
        };
      }
    }
  }

  if (pin?.scope !== "platform") {
    // 2. the shop's own connected gateways, in catalog order (paystack first for legacy shops)
    const rows = await db.shopGateway.findMany({ where: { shopId, isActive: true } });
    const order = (p: string) => (pin?.provider === p ? -1 : p === "paystack" ? 0 : p === "stripe" ? 1 : 2);
    rows.sort((a, b) => order(a.provider) - order(b.provider));
    for (const row of rows) {
      if (!isCollectable(row.provider)) continue;
      if (pin?.provider && pin.provider !== row.provider) continue;
      const creds = await credsFromVault(row.credentials);
      if (creds) {
        return { scope: "shop", provider: row.provider, label: PROVIDER_LABEL[row.provider], creds, feePercent: 0 };
      }
    }

    // 3. legacy: the shop's own Paystack columns
    const legacy = await db.shop.findUnique({ where: { id: shopId }, select: { paystackSecret: true, paystackPublic: true } });
    if (legacy?.paystackSecret && (!pin?.provider || pin.provider === "paystack")) {
      const secret = await decryptSecret(legacy.paystackSecret);
      if (secret) {
        return { scope: "shop", provider: "paystack", label: PROVIDER_LABEL.paystack, creds: { secretKey: secret, publicKey: legacy.paystackPublic ?? "" }, feePercent: 0 };
      }
    }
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
  const result = await db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: orderId, deletedAt: null },
      select: { id: true, shopId: true, total: true, paymentStatus: true, paymentMethod: true, paystackRef: true, shop: { select: { name: true, slug: true, usePlatformPayments: true, currency: true } } },
    });
    if (!order) return { paid: false, scope: null };
    if (order.paymentStatus === "paid") return { paid: true, scope: order.paymentMethod?.endsWith(":platform") ? "platform" : "shop" };

    const platformCollected = order.paymentMethod?.endsWith(":platform") ?? false;
    const providerLabel = isCollectable(order.paymentMethod?.split(":")[0]) ? PROVIDER_LABEL[order.paymentMethod.split(":")[0] as CollectableProvider] : "Paystack";
    await tx.order.update({ where: { id: order.id }, data: { paymentStatus: "paid", paidAt } });

    if (platformCollected) {
      const active = await tx.gatewayConfig.findFirst({ where: { kind: "payment", isActive: true } });
      const fee = platformFee(order.total, active?.feePercent ?? null);
      await tx.ledgerEntry.createMany({
        // held until an admin releases them — the shop can then withdraw
        data: [
          { shopId: order.shopId, orderId: order.id, type: "sale", status: "pending", amount: order.total, currency: order.shop.currency, note: `Order ${order.id.slice(-6).toUpperCase()} paid via ${providerLabel}` },
          ...(fee > 0 ? [{ shopId: order.shopId, orderId: order.id, type: "fee", status: "pending", amount: -fee, currency: order.shop.currency, note: `Platform fee ${active?.feePercent}%` }] : []),
        ],
      });
    }
    return {
      paid: true,
      scope: platformCollected ? "platform" : "shop",
      shopId: order.shopId,
      shopName: order.shop.name,
      currency: order.shop.currency,
      total: order.total,
      ref: order.id.slice(-6).toUpperCase(),
      providerLabel,
    };
  });

  if (result.paid && result.ref) {
    // best-effort notifications (outside the money transaction)
    await notify({
      audience: "shop",
      shopId: result.shopId,
      kind: "order_paid",
      title: `Paid order #${result.ref} — ${result.currency} ${result.total.toFixed(2)}`,
      body: `Payment received via ${result.providerLabel}.${result.scope === "platform" ? " The money is on your balance once the platform releases it." : ""}`,
      href: "/app/orders",
    });
    if (result.scope === "platform") {
      await notify({
        audience: "admin",
        kind: "order_paid",
        title: `${result.shopName} — paid order #${result.ref} (${result.currency} ${result.total.toFixed(2)})`,
        body: "Money arrived in the platform's gateway account. The shop's share (minus the fee) is on hold until you release it in the Ledger.",
        href: "/admin",
      });
    }
  }
  return { paid: result.paid, scope: result.scope === "platform" ? "platform" : result.scope === "shop" ? "shop" : null };
}

/** Find a pay-now order by its gateway reference (works for every provider). */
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
