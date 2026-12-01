import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { encryptSecret, decryptSecret, maskSecret } from "@/lib/crypto";
import { SHOP_PAYMENT_GATEWAYS } from "@/lib/gateways";

// Route reads/writes session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * The shop's OWN payment gateways — "I have my own Paystack / Stripe /
 * Flutterwave, pay me directly." Money moves straight from the customer to the
 * shop's account; the platform only records that the payment happened. Secrets
 * are encrypted at rest and always shown masked.
 */

async function loadRows(shopId: string) {
  const rows = await db.shopGateway.findMany({ where: { shopId } });
  const out: Record<string, { credentials: Record<string, string>; masked: Record<string, string | null>; isActive: boolean }> = {};
  for (const row of rows) {
    const plain = await decryptSecret(row.credentials || null);
    const creds = plain ? (JSON.parse(plain) as Record<string, string>) : {};
    const masked: Record<string, string | null> = {};
    for (const [k, v] of Object.entries(creds)) masked[k] = v ? maskSecret(v) : null;
    out[row.provider] = { credentials: creds, masked, isActive: row.isActive };
  }
  return out;
}

export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);

  // one-time import: shops that saved Paystack keys before multi-gateway
  // support keep working — lift the legacy columns into a proper row.
  const shop = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { paystackSecret: true, paystackPublic: true } });
  if (shop?.paystackSecret) {
    const existing = await db.shopGateway.findFirst({ where: { shopId: ctx.shop.id, provider: "paystack" } });
    if (!existing) {
      await db.shopGateway.create({
        data: { shopId: ctx.shop.id, provider: "paystack", credentials: (await encryptSecret(JSON.stringify({ secretKey: shop.paystackSecret, publicKey: shop.paystackPublic ?? "" }))) ?? "", isActive: true },
      });
    }
  }

  const connected = await loadRows(ctx.shop.id);
  const gateways = SHOP_PAYMENT_GATEWAYS.map((g) => {
    const row = connected[g.id];
    return {
      provider: g.id,
      label: g.label,
      blurb: g.blurb,
      fields: g.fields,
      connected: Boolean(row),
      active: Boolean(row?.isActive),
      masked: row?.masked ?? null,
    };
  });
  return Response.json({ gateways });
}

/** Save (or update) a gateway's keys / toggle it on or off. */
export async function POST(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  const provider = String(body?.provider ?? "").trim();
  const preset = SHOP_PAYMENT_GATEWAYS.find((g) => g.id === provider);
  if (!preset) return jsonError("Unknown payment gateway.");
  const isActive = body?.isActive === undefined ? true : Boolean(body.isActive);

  const row = await db.shopGateway.findUnique({ where: { shopId_provider: { shopId: ctx.shop.id, provider } } });
  const current: Record<string, string> = {};
  if (row) {
    const plain = await decryptSecret(row.credentials || null);
    Object.assign(current, plain ? (JSON.parse(plain) as Record<string, string>) : {});
  }

  // merge provided credentials; a masked value means "leave it as is"
  for (const field of preset.fields) {
    const value = String(body?.credentials?.[field.name] ?? "").trim();
    if (!value) continue;
    if (value.includes("…")) continue; // masked echo of the stored value
    current[field.name] = value;
  }

  if (isActive && !current.secretKey && !current.apiKey && !current.clientSecret && !current.keySecret) {
    return jsonError("Paste the gateway's secret key first — without it we can't collect payments for you.");
  }

  const credentials = (await encryptSecret(JSON.stringify(current))) ?? "";
  await db.shopGateway.upsert({
    where: { shopId_provider: { shopId: ctx.shop.id, provider } },
    create: { shopId: ctx.shop.id, provider, credentials, isActive },
    update: { credentials, isActive },
  });
  return Response.json({ ok: true });
}

/** Disconnect a gateway — the row goes away; legacy columns stay untouched. */
export async function DELETE(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const provider = String(new URL(req.url).searchParams.get("provider") ?? "").trim();
  if (!SHOP_PAYMENT_GATEWAYS.some((g) => g.id === provider)) return jsonError("Unknown payment gateway.");
  await db.shopGateway.deleteMany({ where: { shopId: ctx.shop.id, provider } });
  return Response.json({ ok: true });
}
