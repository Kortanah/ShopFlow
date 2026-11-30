import { jsonError } from "@/lib/auth";
import { resolvePaystackKeys, fulfillPaidOrder, orderByReference } from "@/lib/pay";
import { verifyTransaction } from "@/lib/paystack";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Customer came back from the Paystack page (?pay=<reference> on the mini
 * shop). We ask Paystack directly whether the charge went through and confirm
 * the order + ledger when it did. Works for both platform-collected and
 * shop-collected payments — we pick the same keyset that started them.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const reference = String(new URL(req.url).searchParams.get("reference") ?? "").trim();
  if (!reference) return jsonError("Missing payment reference.");

  const order = await orderByReference(reference);
  if (!order || order.shop.slug !== slug) return jsonError("Payment not found.", 404);

  const keys = await resolvePaystackKeys(order.shop.id, order.shop.usePlatformPayments);
  if (!keys) return jsonError("No payment gateway is configured for this shop.", 409);

  const check = await verifyTransaction(keys.secretKey, reference);
  if (!check.success) {
    return Response.json({ ok: true, paid: false, message: check.message, paymentStatus: order.paymentStatus });
  }
  // guard against a different amount sneaking through
  if (check.amountMinor !== null && check.amountMinor + 1 < Math.round(order.total * 100)) {
    return jsonError("The amount Paystack confirmed doesn't match this order — contact the shop.", 409);
  }
  const result = await fulfillPaidOrder(order.id, check.paidAt ?? new Date());
  return Response.json({
    ok: true,
    paid: result.paid,
    scope: keys.scope,
    paymentStatus: result.paid ? "paid" : order.paymentStatus,
    reference,
    total: order.total,
    message: result.paid ? `Payment confirmed — thank you! ${order.shop.name} has your order and it's on its way.` : check.message,
  });
}
