/**
 * Multi-gateway collection — start a hosted payment and confirm it later, for
 * every provider the system can actually run end-to-end. Each shop pays through
 * either the platform's gateway or its own keys (see lib/pay), and the flow is
 * always the same shape: initCollection hands back a hosted URL the customer is
 * redirected to; verifyCollection asks the provider whether the charge went
 * through once the customer comes back.
 *
 * References: Paystack and Flutterwave accept our own reference (SFS-…), Stripe
 * does not — there we create a Checkout Session and use ITS session id (cs_…)
 * as the reference we store and verify against.
 */

export const COLLECTABLE_PROVIDERS = ["paystack", "stripe", "flutterwave"] as const;
export type CollectableProvider = (typeof COLLECTABLE_PROVIDERS)[number];

export const PROVIDER_LABEL: Record<CollectableProvider, string> = {
  paystack: "Paystack",
  stripe: "Stripe",
  flutterwave: "Flutterwave",
};

export function isCollectable(provider: string | null | undefined): provider is CollectableProvider {
  return (COLLECTABLE_PROVIDERS as readonly string[]).includes(provider ?? "");
}

export type CollectionInit = {
  email: string;
  amountMinor: number; // integer minor units (pesewas/cents)
  currency: string;
  reference: string; // our SFS-… reference (used as tx_ref / client_reference_id)
  callbackUrl: string; // hosted pages redirect back here (mini shop ?pay=<reference>)
  metadata?: Record<string, unknown>;
};

export type CollectionInitResult = {
  redirectUrl: string;
  reference: string; // the reference to store — may differ from the input (Stripe session id)
  providerLabel: string;
};

export type CollectionVerify = {
  success: boolean;
  amountMinor: number | null;
  currency: string | null;
  paidAt: Date | null;
  message: string;
};

// ─── Paystack ────────────────────────────────────────────────────────────────

async function initPaystack(creds: Record<string, string>, input: CollectionInit): Promise<CollectionInitResult> {
  const res = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: { Authorization: `Bearer ${creds.secretKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: input.email,
      amount: input.amountMinor,
      currency: input.currency,
      reference: input.reference,
      callback_url: input.callbackUrl,
      metadata: input.metadata ?? {},
    }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: { authorization_url?: string } } | null;
  if (!res.ok || !body?.status || !body.data?.authorization_url) {
    throw new Error(body?.message || "Paystack could not start this payment — try payment on delivery.");
  }
  return { redirectUrl: body.data.authorization_url, reference: input.reference, providerLabel: PROVIDER_LABEL.paystack };
}

async function verifyPaystack(creds: Record<string, string>, reference: string): Promise<CollectionVerify> {
  const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${creds.secretKey}` },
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

// ─── Stripe ──────────────────────────────────────────────────────────────────

async function initStripe(creds: Record<string, string>, input: CollectionInit): Promise<CollectionInitResult> {
  // Stripe Checkout Sessions are created form-encoded; the hosted page is session.url.
  const params = new URLSearchParams();
  params.set("mode", "payment");
  params.set("success_url", input.callbackUrl);
  params.set("cancel_url", input.callbackUrl);
  params.set("customer_email", input.email);
  params.set("client_reference_id", input.reference);
  params.set("metadata[reference]", input.reference);
  params.set("line_items[0][quantity]", "1");
  params.set("line_items[0][price_data][currency]", input.currency.toLowerCase());
  params.set("line_items[0][price_data][unit_amount]", String(input.amountMinor));
  const shopName = typeof input.metadata?.shop === "string" ? input.metadata.shop : "Order payment";
  params.set("line_items[0][price_data][product_data][name]", shopName);

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${creds.secretKey}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as { id?: string; url?: string; message?: string; error?: { message?: string } } | null;
  if (!res.ok || !body?.url || !body.id) {
    throw new Error(body?.error?.message || body?.message || "Stripe could not start this payment — try payment on delivery.");
  }
  // Stripe ignores our reference — the session id IS the reference we verify against.
  return { redirectUrl: body.url, reference: body.id, providerLabel: PROVIDER_LABEL.stripe };
}

async function verifyStripe(creds: Record<string, string>, reference: string): Promise<CollectionVerify> {
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${creds.secretKey}` },
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as
    | { payment_status?: string; amount_total?: number; currency?: string; message?: string; error?: { message?: string } } | null;
  if (!res.ok || !body) {
    return { success: false, amountMinor: null, currency: null, paidAt: null, message: body?.error?.message || body?.message || "Could not verify this payment." };
  }
  const ok = body.payment_status === "paid";
  return {
    success: ok,
    amountMinor: typeof body.amount_total === "number" ? body.amount_total : null,
    currency: body.currency ? body.currency.toUpperCase() : null,
    paidAt: ok ? new Date() : null,
    message: ok ? "Payment confirmed." : `Payment is ${body.payment_status ?? "pending"}.`,
  };
}

// ─── Flutterwave ─────────────────────────────────────────────────────────────

async function initFlutterwave(creds: Record<string, string>, input: CollectionInit): Promise<CollectionInitResult> {
  // Flutterwave takes the amount in major units (GHS, USD, NGN…).
  const res = await fetch("https://api.flutterwave.com/v3/payments", {
    method: "POST",
    headers: { Authorization: `Bearer ${creds.secretKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      tx_ref: input.reference,
      amount: Math.round(input.amountMinor) / 100,
      currency: input.currency,
      redirect_url: input.callbackUrl,
      customer: { email: input.email, phone: typeof input.metadata?.phone === "string" ? input.metadata.phone : undefined },
      meta: input.metadata ?? {},
    }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as { status?: string; message?: string; data?: { link?: string } } | null;
  if (!res.ok || body?.status !== "success" || !body.data?.link) {
    throw new Error(body?.message || "Flutterwave could not start this payment — try payment on delivery.");
  }
  return { redirectUrl: body.data.link, reference: input.reference, providerLabel: PROVIDER_LABEL.flutterwave };
}

async function verifyFlutterwave(creds: Record<string, string>, reference: string): Promise<CollectionVerify> {
  const res = await fetch(`https://api.flutterwave.com/v3/transactions/verify_by_reference?url=${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${creds.secretKey}` },
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as
    | { status?: string; message?: string; data?: { status?: string; amount?: number; currency?: string; created_at?: string } }
    | null;
  if (!res.ok || body?.status !== "success" || !body?.data) {
    return { success: false, amountMinor: null, currency: null, paidAt: null, message: body?.message || "Could not verify this payment." };
  }
  const ok = body.data.status === "successful";
  return {
    success: ok,
    amountMinor: typeof body.data.amount === "number" ? Math.round(body.data.amount * 100) : null,
    currency: body.data.currency ?? null,
    paidAt: body.data.created_at ? new Date(body.data.created_at) : null,
    message: ok ? "Payment confirmed." : `Payment is ${body.data.status ?? "pending"}.`,
  };
}

// ─── Dispatch ────────────────────────────────────────────────────────────────

export async function initCollection(provider: CollectableProvider, creds: Record<string, string>, input: CollectionInit): Promise<CollectionInitResult> {
  switch (provider) {
    case "paystack":
      return initPaystack(creds, input);
    case "stripe":
      return initStripe(creds, input);
    case "flutterwave":
      return initFlutterwave(creds, input);
  }
}

export async function verifyCollection(provider: CollectableProvider, creds: Record<string, string>, reference: string): Promise<CollectionVerify> {
  switch (provider) {
    case "paystack":
      return verifyPaystack(creds, reference);
    case "stripe":
      return verifyStripe(creds, reference);
    case "flutterwave":
      return verifyFlutterwave(creds, reference);
  }
}
