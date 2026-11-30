import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { encryptSecret, decryptSecret, maskSecret } from "@/lib/crypto";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * The shop's OWN Paystack keys — "I have my own Paystack, pay me directly."
 * Money moves straight from the customer to the shop's Paystack account; the
 * platform only records that the payment happened. Secrets are encrypted at
 * rest and always shown masked.
 */
export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const shop = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { paystackSecret: true, paystackPublic: true, usePlatformPayments: true } });
  if (!shop) return jsonError("Shop not found.", 404);
  let masked: string | null = null;
  if (shop.paystackSecret) {
    const plain = await decryptSecret(shop.paystackSecret);
    masked = plain ? maskSecret(plain) : null;
  }
  return Response.json({
    publicKey: shop.paystackPublic ?? "",
    secretMasked: masked,
    hasKeys: Boolean(shop.paystackSecret),
    usePlatformPayments: shop.usePlatformPayments,
  });
}

export async function POST(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  const secretKey = String(body?.secretKey ?? "").trim();
  const publicKey = String(body?.publicKey ?? "").trim();

  if (!secretKey.startsWith("sk_")) return jsonError("That doesn't look like a Paystack secret key — it should start with sk_ (sk_test_… or sk_live_…).");
  if (!publicKey.startsWith("pk_")) return jsonError("That doesn't look like a Paystack public key — it should start with pk_.");

  const current = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { paystackSecret: true } });
  // a masked value means "leave it as is" — only overwrite with a fresh key
  const unchanged = current?.paystackSecret && secretKey.includes("…");
  const data = {
    ...(unchanged ? {} : { paystackSecret: await encryptSecret(secretKey) }),
    paystackPublic: publicKey,
  };
  await db.shop.update({ where: { id: ctx.shop.id }, data });
  return Response.json({ ok: true });
}

export async function DELETE() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  await db.shop.update({ where: { id: ctx.shop.id }, data: { paystackSecret: null, paystackPublic: null } });
  return Response.json({ ok: true });
}
