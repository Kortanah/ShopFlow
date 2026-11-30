import { fulfillPaidOrder, orderByReference } from "@/lib/pay";
import { verifyWebhookSignature } from "@/lib/paystack";
import { decryptSecret } from "@/lib/crypto";
import { db } from "@/lib/db";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Paystack webhook — the platform gets notified the moment money moves, even
 * if the customer never makes it back to the mini shop (closed tab, network).
 * The payload is signed with HMAC-SHA512 using whichever secret started the
 * charge: we try the platform's active Paystack key first, then every shop's
 * own key, and trust the first signature that verifies. charge.success events
 * confirm the order and (for platform-collected payments) credit the ledger —
 * idempotently, so duplicate deliveries never double-credit.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const signature = req.headers.get("x-paystack-signature");

  let event: { event?: string; data?: { reference?: string; status?: string; amount?: number; paid_at?: string } } | null = null;
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("bad json", { status: 400 });
  }

  const reference = String(event?.data?.reference ?? "").trim();
  if (!reference) return Response.json({ received: true });

  const order = await orderByReference(reference);

  // candidate secrets: the platform's active Paystack config + the shop's own key
  const candidates: { label: string; secretKey: string }[] = [];
  const active = await db.gatewayConfig.findFirst({ where: { kind: "payment", isActive: true } });
  if (active?.provider === "paystack") {
    const plain = await decryptSecret(active.credentials || null);
    if (plain) {
      try {
        const creds = JSON.parse(plain) as Record<string, string>;
        if (creds.secretKey) candidates.push({ label: "platform", secretKey: creds.secretKey });
      } catch { /* skip */ }
    }
  }
  const shopId = order?.shop.id ?? null;
  if (shopId) {
    const row = await db.shop.findUnique({ where: { id: shopId }, select: { paystackSecret: true } });
    const secret = await decryptSecret(row?.paystackSecret || null);
    if (secret) candidates.push({ label: "shop", secretKey: secret });
  }

  const matched = candidates.find((c) => verifyWebhookSignature(raw, signature, c.secretKey));
  if (!matched) {
    // an unsigned or foreign webhook — ignore quietly, Paystack retries otherwise
    return Response.json({ received: true });
  }

  if (event?.event === "charge.success" && order && event.data?.status === "success") {
    const paidAt = event.data.paid_at ? new Date(event.data.paid_at) : new Date();
    await fulfillPaidOrder(order.id, paidAt);
  }

  return Response.json({ received: true });
}
