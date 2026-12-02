import { db } from "@/lib/db";
import { jsonError } from "@/lib/auth";
import { getPlatformSettings } from "@/lib/platform-settings";
import { resolveCollectionGateway } from "@/lib/pay";
import { initCollection } from "@/lib/collectors";
import { randomUUID } from "crypto";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

type OrderItemInput = { productId: string; qty: number };

/**
 * In-app ordering from the mini shop. The customer pays ONE of two ways:
 *  - "delivery" — payment on delivery: they leave their phone + address; the
 *    shop collects payment when the order arrives.
 *  - "paynow"   — pay right here with the shop's payment method (the platform
 *    gateway); the order is marked processing so the shop confirms it.
 *
 * The phone number is the customer's identity: the first order saves the
 * address, later orders reuse it (the mini shop offers the saved address to
 * confirm or change). Stock is checked and deducted atomically so nobody pays
 * for a sold-out line.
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

  // ── the customer's phone is their identity ──
  const contact = String(body?.contact ?? "").trim();
  const digits = contact.replace(/[^0-9]/g, "");
  if (digits.length < 7) return jsonError("Enter a valid phone number — it's how the shop reaches you.");

  // ── delivery mode ──
  const deliveryMode = body?.deliveryMode === "paynow" ? "paynow" : "delivery";
  const address = String(body?.address ?? "").trim();
  if (deliveryMode === "delivery" && address.length < 8) {
    return jsonError("Enter your delivery address — street, area and any landmark that helps.");
  }

  const customerName = String(body?.customerName ?? "").trim() || `Customer ${digits.slice(-4)}`;

  // ── payment: the platform's gateway "on behalf of" the shop (platform
  //    ledger) or the shop's own connected gateway (direct) — delivery orders
  //    skip this entirely ──
  const gw = deliveryMode === "paynow" ? await resolveCollectionGateway(shop.id, shop.usePlatformPayments) : null;
  if (deliveryMode === "paynow" && !gw) {
    return jsonError("Online payment isn't available for this shop yet — choose payment on delivery.", 409);
  }
  const paystackRef = gw ? `SFS-${randomUUID().slice(0, 8).toUpperCase()}` : null;
  const paymentMethod = deliveryMode === "paynow" && gw ? `${gw.provider}:${gw.scope}` : "on_delivery";
  const paymentStatus = deliveryMode === "paynow" && gw ? "processing" : "unpaid";
  const providerLabel = gw ? (gw.scope === "platform" ? `${gw.label} (ShopFlow)` : gw.label) : null;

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
  const itemsJson = JSON.stringify(products.map((p) => ({ productId: p.id, name: p.name, qty: wanted.get(p.id) ?? 0, price: p.price })));
  const noteParts = [deliveryMode === "delivery" ? `Deliver to: ${address}` : "Customer pays online at checkout", String(body?.note ?? "").trim()].filter(Boolean);
  const note = noteParts.join(" — ").slice(0, 400) || null;

  // ── create order + deduct stock in one transaction ──
  const result = await db
    .$transaction(async (tx) => {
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
          customerPhone: contact,
          items: itemsJson,
          total,
          status: "new",
          source: "webapp",
          paymentMethod,
          paymentStatus,
          deliveryMode,
          deliveryAddress: deliveryMode === "delivery" ? address : null,
          paystackRef,
          note,
        },
      });
    })
    .catch((e: Error) => {
      if (e.message.startsWith("stock:")) return jsonError(`Someone just bought the last ${e.message.slice(6)} — sorry!`, 409);
      throw e;
    });
  if (result instanceof Response) return result;

  // new pay-on-delivery order — tell the shop (paid orders notify when the payment confirms)
  if (paymentMethod === "on_delivery") {
    const { notify } = await import("@/lib/notify");
    await notify({
      audience: "shop",
      shopId: shop.id,
      kind: "order_placed",
      title: `New order #${result.id.slice(-6).toUpperCase()} — ${shop.currency} ${result.total.toFixed(2)} (pay on delivery)`,
      body: `${customerName || "A customer"} placed an order and will pay when it arrives.`,
      href: "/app/orders",
    });
  }

  // ── remember the customer (name + latest address) for next time ──
  const existing = await db.customer.findFirst({ where: { shopId: shop.id, phone: { in: [contact, digits] } }, select: { id: true } });
  if (existing) {
    await db.customer.update({
      where: { id: existing.id },
      data: { name: customerName, address: address || undefined, orderCount: { increment: 1 } },
    });
  } else {
    await db.customer.create({
      data: { shopId: shop.id, phone: contact, name: customerName, address: address || null, orderCount: 1 },
    });
  }

  // ── pay now: start the gateway charge and send the customer to it ──
  if (gw && paystackRef) {
    const origin = new URL(req.url).origin;
    try {
      // Stripe ignores our reference and verifies by session id — let its
      // success_url template drop the session id where our flow expects it.
      const callbackUrl = gw.provider === "stripe" ? `${origin}/s/${slug}?pay={CHECKOUT_SESSION_ID}` : `${origin}/s/${slug}?pay=${paystackRef}`;
      const init = await initCollection(gw.provider, gw.creds, {
        email: `${digits}@pay.shopflow.app`,
        amountMinor: Math.round(result.total * 100),
        currency: shop.currency,
        reference: paystackRef,
        callbackUrl,
        metadata: { orderId: result.id, shop: shop.name, phone: contact, deliveryAddress: address || null },
      });
      // Stripe hands back its session id as the reference — store that instead.
      const finalRef = init.reference;
      if (finalRef !== paystackRef) await db.order.update({ where: { id: result.id }, data: { paystackRef: finalRef } });
      return Response.json({
        ok: true,
        order: { id: result.id, ref: result.id.slice(-6).toUpperCase(), total: result.total, paymentStatus: result.paymentStatus },
        payment: {
          kind: "gateway" as const,
          providerLabel: init.providerLabel,
          authorizationUrl: init.redirectUrl,
          reference: finalRef,
          message: `Redirecting you to ${init.providerLabel} to pay ${result.total.toFixed(2)} ${shop.currency} — your order is reserved.`,
        },
      });
    } catch (e) {
      // the order stays "processing" — the owner sees it and can follow up by phone
      return jsonError(e instanceof Error ? e.message : "Could not start the payment — the shop will contact you.", 502);
    }
  }

  return Response.json({
    ok: true,
    order: { id: result.id, ref: result.id.slice(-6).toUpperCase(), total: result.total, paymentStatus: result.paymentStatus },
    payment: {
      kind: "direct" as const,
      providerLabel: null,
      message: `Order ${result.id.slice(-6).toUpperCase()} is in. ${shop.name} will deliver to your address — payment is collected on delivery.`,
    },
  });
}
