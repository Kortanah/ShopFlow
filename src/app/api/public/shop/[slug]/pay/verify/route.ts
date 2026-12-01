import { jsonError } from "@/lib/auth";
import { resolveCollectionGateway, fulfillPaidOrder, orderByReference } from "@/lib/pay";
import { isCollectable, verifyCollection } from "@/lib/collectors";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Customer came back from the gateway's hosted page (?pay=<reference> on the
 * mini shop). We ask the provider directly whether the charge went through and
 * confirm the order + ledger when it did. Works for Paystack, Stripe and
 * Flutterwave, platform-collected or shop-collected — the order remembers
 * which provider and keyset started it, and we use exactly that one.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const reference = String(new URL(req.url).searchParams.get("reference") ?? "").trim();
  if (!reference) return jsonError("Missing payment reference.");

  const order = await orderByReference(reference);
  if (!order || order.shop.slug !== slug) return jsonError("Payment not found.", 404);

  const [providerRaw, scopeRaw] = (order.paymentMethod ?? "").split(":");
  if (!isCollectable(providerRaw)) return jsonError("No payment gateway is configured for this shop.", 409);
  const scope = scopeRaw === "platform" ? "platform" : "shop";
  const gw = await resolveCollectionGateway(order.shop.id, order.shop.usePlatformPayments, { provider: providerRaw, scope });
  if (!gw) return jsonError("No payment gateway is configured for this shop.", 409);

  const check = await verifyCollection(providerRaw, gw.creds, reference);
  if (!check.success) {
    return Response.json({ ok: true, paid: false, message: check.message, paymentStatus: order.paymentStatus });
  }
  // guard against a different amount sneaking through
  if (check.amountMinor !== null && check.amountMinor + 1 < Math.round(order.total * 100)) {
    return jsonError("The amount the gateway confirmed doesn't match this order — contact the shop.", 409);
  }
  const result = await fulfillPaidOrder(order.id, check.paidAt ?? new Date());
  return Response.json({
    ok: true,
    paid: result.paid,
    scope: gw.scope,
    paymentStatus: result.paid ? "paid" : order.paymentStatus,
    reference,
    total: order.total,
    message: result.paid ? `Payment confirmed — thank you! ${order.shop.name} has your order and it's on its way.` : check.message,
  });
}
