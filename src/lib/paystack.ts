import { createHmac, timingSafeEqual } from "crypto";

/**
 * Paystack HTTP client for the two collection modes:
 *  - platform-collected ("on behalf of" the shop): the platform's Paystack
 *    account charges the customer, the ledger records what the shop is owed,
 *    and the shop withdraws when it wants its money.
 *  - shop-collected: the shop's OWN Paystack secret charges directly — money
 *    never touches the platform, we only record that a payment happened.
 *
 * Amounts go out in the minor unit (kobo/pesewas/cents) per Paystack's API.
 */

const PAYSTACK_BASE = "https://api.paystack.co";

export type PaystackInit = {
  secretKey: string;
  email: string;
  amountMinor: number;
  currency: string;
  reference: string;
  callbackUrl: string;
  metadata?: Record<string, unknown>;
};

export async function initTransaction(init: PaystackInit): Promise<{ authorizationUrl: string; accessCode: string; reference: string }> {
  const res = await fetch(`${PAYSTACK_BASE}/transaction/initialize`, {
    method: "POST",
    headers: { Authorization: `Bearer ${init.secretKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: init.email,
      amount: init.amountMinor,
      currency: init.currency,
      reference: init.reference,
      callback_url: init.callbackUrl,
      metadata: init.metadata ?? {},
    }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: { authorization_url?: string; access_code?: string; reference?: string } } | null;
  if (!res.ok || !body?.status || !body.data?.authorization_url) {
    throw new Error(body?.message || "Paystack could not start this payment — try payment on delivery.");
  }
  return { authorizationUrl: body.data.authorization_url, accessCode: body.data.access_code ?? "", reference: body.data.reference ?? init.reference };
}

export type PaystackVerification = {
  success: boolean;
  amountMinor: number | null;
  currency: string | null;
  paidAt: Date | null;
  message: string;
};

export async function verifyTransaction(secretKey: string, reference: string): Promise<PaystackVerification> {
  const res = await fetch(`${PAYSTACK_BASE}/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as
    | { status?: boolean; message?: string; data?: { status?: string; amount?: number; currency?: string; paid_at?: string } }
    | null;
  if (!res.ok || !body?.status || !body.data) {
    return { success: false, amountMinor: null, currency: null, paidAt: null, message: body?.message || "Could not verify this payment." };
  }
  const ok = body.data.status === "success";
  return {
    success: ok,
    amountMinor: typeof body.data.amount === "number" ? body.data.amount : null,
    currency: body.data.currency ?? null,
    paidAt: body.data.paid_at ? new Date(body.data.paid_at) : null,
    message: ok ? "Payment confirmed." : `Payment is ${body.data.status ?? "pending"}.`,
  };
}

/** Paystack signs webhooks with HMAC-SHA512 of the raw body using the secret key. */
export function verifyWebhookSignature(rawBody: string, signature: string | null, secretKey: string): boolean {
  if (!signature) return false;
  const expected = createHmac("sha512", secretKey).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Platform fee on a sale, rounded to 2dp so ledger sums stay clean. */
export function platformFee(gross: number, feePercent: number | null | undefined): number {
  if (!feePercent || feePercent <= 0) return 0;
  return Math.round(gross * (feePercent / 100) * 100) / 100;
}
