# One-shot: rewire verify + checkout routes from Paystack-only to multi-gateway.
import io

# ── verify route ──
p = "src/app/api/public/shop/[slug]/pay/verify/route.ts"
s = open(p).read()
s = s.replace(
    'import { jsonError } from "@/lib/auth";\nimport { resolvePaystackKeys, fulfillPaidOrder, orderByReference } from "@/lib/pay";\nimport { verifyTransaction } from "@/lib/paystack";',
    'import { jsonError } from "@/lib/auth";\nimport { resolveCollectionGateway, fulfillPaidOrder, orderByReference } from "@/lib/pay";\nimport { isCollectable, verifyCollection } from "@/lib/collectors";'
)
s = s.replace(
    """/**
 * Customer came back from the Paystack page (?pay=<reference> on the mini
 * shop). We ask Paystack directly whether the charge went through and confirm
 * the order + ledger when it did. Works for both platform-collected and
 * shop-collected payments — we pick the same keyset that started them.
 */""",
    """/**
 * Customer came back from the gateway's hosted page (?pay=<reference> on the
 * mini shop). We ask the provider directly whether the charge went through and
 * confirm the order + ledger when it did. Works for Paystack, Stripe and
 * Flutterwave, platform-collected or shop-collected — the order remembers
 * which provider and keyset started it, and we use exactly that one.
 */"""
)
s = s.replace(
    """  const keys = await resolvePaystackKeys(order.shop.id, order.shop.usePlatformPayments);
  if (!keys) return jsonError("No payment gateway is configured for this shop.", 409);

  const check = await verifyTransaction(keys.secretKey, reference);""",
    """  const [providerRaw, scopeRaw] = (order.paymentMethod ?? "").split(":");
  if (!isCollectable(providerRaw)) return jsonError("No payment gateway is configured for this shop.", 409);
  const scope = scopeRaw === "platform" ? "platform" : "shop";
  const gw = await resolveCollectionGateway(order.shop.id, order.shop.usePlatformPayments, { provider: providerRaw, scope });
  if (!gw) return jsonError("No payment gateway is configured for this shop.", 409);

  const check = await verifyCollection(providerRaw, gw.creds, reference);"""
)
s = s.replace('The amount Paystack confirmed doesn', 'The amount the gateway confirmed doesn')
s = s.replace(
    "    ok: true,\n    paid: result.paid,\n    scope: keys.scope,",
    "    ok: true,\n    paid: result.paid,\n    scope: gw.scope,"
)
open(p, "w").write(s)
print("verify:", "verifyCollection" in s and "resolvePaystackKeys" not in s)

# ── checkout info route ──
p = "src/app/api/public/shop/[slug]/checkout/route.ts"
s = open(p).read()
s = s.replace('import { resolvePaystackKeys } from "@/lib/pay";', 'import { resolveCollectionGateway } from "@/lib/pay";')
s = s.replace(
    """  const paystack = await resolvePaystackKeys(shop.id, shop.usePlatformPayments);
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
  });""",
    """  const gw = await resolveCollectionGateway(shop.id, shop.usePlatformPayments);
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
      providerLabel: gw?.label ?? (platformPayments ? active!.label || gatewayPreset("payment", active!.provider)?.label || active!.provider : null),
      feePercent: active?.feePercent ?? null,
      gatewayAvailable: Boolean(gw),
    },
  });"""
)
open(p, "w").write(s)
print("checkout:", "gatewayAvailable" in s and "resolvePaystackKeys" not in s)
