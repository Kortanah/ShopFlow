import { db } from "@/lib/db";
import { jsonError } from "@/lib/auth";
import { gatewayPreset } from "@/lib/gateways";
import { getPlatformSettings } from "@/lib/platform-settings";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

type OrderItemInput = { productId: string; qty: number };

/**
 * In-app ordering from the mini shop: the visitor picks products, leaves a
 * phone number or email, and pays with the payment method the shop offers
 * (the platform's gateway when the shop opted in, otherwise pay-the-shop
 * directly on delivery/pickup). Stock is checked and deducted atomically —
 * a sold-out line rejects the whole order so nobody pays for nothing.
 */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const body = await req.json().catch(() => null);

  const platform = await getPlatformSettings();
  if (!platform.siteOrdersEnabled) return jsonError("This shop is not accepting in-app orders right now.", 403);

  const shop = await db.shop.findFirst({
    where: { slug },
    select: { id: true, name: true, currency: true, published: true, usePlatformPayments: true },
  });
  if (!shop || !shop.published) return jsonError("Shop not found", 404);

  // ── validate the customer's identity field (phone or email) ──
  const contactType = body?.contactType === "email" ? "email" : "phone";
  const contact = String(body?.contact ?? "").trim();
  if (contactType === "email") {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact)) return jsonError("Enter a valid email address.");
  } else {
    const digits = contact.replace(/[^0-9+]/g, "");
    if (digits.replace(/[^0-9]/g, "").length < 7) return jsonError("Enter a valid phone number.");
  }
  const customerName = String(body?.customerName ?? "").trim() || (contactType === "email" ? contact.split("@")[0] : contact);

  // ── validate items against the live catalog (prices come from the DB only) ──
  const rawItems = Array.isArray(body?.items) ? (body.items as OrderItemInput[]) : [];
  if (!rawItems.length) return jsonError("Your order is empty.");
  if (rawItems.length > 30) return jsonError("Too many different products in one order.");

  const wanted = new Map<string, number>();
  for (const it of rawItems) {
    const id = String(it?.productId ?? "");
    const qty = Math.floor(Number(it?.qty ?? 0));
    if (!id || qty < 1 || qty > 99) return jsonError("Invalid product quantity.");
    wanted.set(id, (wanted.get(id) ?? 0) + qty);
  }

  const products = await db.product.findMany({
    where: { shopId: shop.id, active: true, id: { in: [...wanted.keys()] } },
    select: { id: true, name: true, price: true, stock: true },
  });
  if (products.length !== wanted.size) return jsonError("Some products are no longer available — refresh and try again.");

  const unavailable = products.filter((p) => p.stock < (wanted.get(p.id) ?? 0));
  if (unavailable.length) {
    return jsonError(`Not enough stock for: ${unavailable.map((p) => p.name).join(", ")}.`, 409);
  }

  const total = products.reduce((s, p) => s + p.price * (wanted.get(p.id) ?? 0), 0);

  // ── payment method: the platform gateway when the shop opted in ──
  const active = shop.usePlatformPayments
    ? await db.gatewayConfig.findFirst({ where: { kind: "payment", isActive: true } })
    : null;
  const paymentMethod = active ? `platform:${active.provider}` : "on_delivery";
  const paymentStatus = active ? "processing" : "unpaid";

  // ── create order + deduct stock in one transaction ──
  const itemsJson = JSON.stringify(
    products.map((p) => ({ productId: p.id, name: p.name, qty: wanted.get(p.id) ?? 0, price: p.price }))
  );

  const result = await db.$transaction(async (tx) => {
    for (const p of products) {
      const qty = wanted.get(p.id) ?? 0;
      const updated = await tx.product.updateMany({
        where: { id: p.id, shopId: shop.id, stock: { gte: qty } },
        data: { stock: { decrement: qty } },
      });
      if (updated.count === 0) throw new Error(`stock:${p.name}`);
    }
    return tx.order.create({
      data: {
        shopId: shop.id,
        customerName,
        customerPhone: contactType === "phone" ? contact : null,
        items: itemsJson,
        total,
        status: "new",
        source: "webapp",
        paymentMethod,
        paymentStatus,
        note: contactType === "email" ? `Contact email: ${contact}` : String(body?.note ?? "").slice(0, 300) || null,
      },
    });
  }).catch((e: Error) => {
    if (e.message.startsWith("stock:")) return jsonError(`Someone just bought the last ${e.message.slice(6)} — sorry!`, 409);
    throw e;
  });
  if (result instanceof Response) return result;

  return Response.json({
    ok: true,
    order: {
      id: result.id,
      ref: result.id.slice(-6).toUpperCase(),
      total: result.total,
      paymentStatus: result.paymentStatus,
    },
    payment:
      active
        ? {
            kind: "platform" as const,
            providerLabel: active.label || (gatewayPreset("payment", active.provider)?.label ?? active.provider),
            feePercent: active.feePercent ?? null,
            message: `Your order is in. ${shop.name} will confirm it and collect payment through ${active.label || (gatewayPreset("payment", active.provider)?.label ?? active.provider)}.`,
          }
        : {
            kind: "direct" as const,
            providerLabel: null,
            message: `Your order is in. ${shop.name} will contact you to arrange payment on delivery or pickup.`,
          },
  });
}
