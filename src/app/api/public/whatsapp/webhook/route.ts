import { db } from "@/lib/db";
import {
  extractInboundMessage,
  findShopForInbound,
  processInbound,
  verifyWebhookSignature,
} from "@/lib/whatsapp";
import { decryptSecret } from "@/lib/crypto";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Meta webhook verification handshake — accepts the env token or any shop's per-shop token. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode === "subscribe" && token && challenge) {
    const shopTokens = await db.shop.findMany({ where: { whatsappVerifyToken: { not: null } }, select: { whatsappVerifyToken: true } });
    const decryptedTokens = await Promise.all(shopTokens.map((s) => decryptSecret(s.whatsappVerifyToken)));
    const allowed = new Set([process.env.WHATSAPP_VERIFY_TOKEN || "shopflow-verify", ...decryptedTokens.filter((t): t is string => Boolean(t))]);
    if (allowed.has(token)) {
      return new Response(challenge, { status: 200, headers: { "content-type": "text/plain" } });
    }
  }
  return new Response("Forbidden", { status: 403 });
}

/**
 * Receiver: signature-verified, stored-before-processing, idempotent.
 * v1: one WhatsApp business number forwards to one project.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("Bad payload", { status: 400 });
  }

  // Resolve the shop first so its own app secret can verify the signature
  // (each connected shop brings its own Meta app / credentials — stored encrypted).
  const shop = await findShopForInbound(payload);
  const appSecret = await decryptSecret(shop?.waAppSecret ?? null);
  if (!verifyWebhookSignature(raw, signature, appSecret)) {
    return new Response("Invalid signature", { status: 401 });
  }

  const inbound = extractInboundMessage(payload);
  if (!inbound) {
    // status updates & read receipts are acknowledged but not chat messages
    return Response.json({ ok: true, ignored: true });
  }

  if (!shop) {
    await db.channelEvent.create({
      data: {
        channel: "whatsapp",
        providerMessageId: inbound.providerMessageId,
        payload: raw,
        status: "failed",
        error: "No connected shop for this inbound message",
      },
    }).catch(() => {});
    return Response.json({ ok: true, dropped: "no-shop" });
  }

  try {
    const result = await processInbound({
      shopId: shop.id,
      customerPhone: inbound.phone,
      customerName: inbound.name,
      text: inbound.text,
      providerMessageId: inbound.providerMessageId,
      rawPayload: raw,
      viaWebhook: true,
    });
    return Response.json({ ok: true, result });
  } catch (err) {
    console.error("[webhook] processing failed", err);
    // Event stays 'received' in the durable inbox so retries can recover it.
    return Response.json({ ok: true, retriable: true }, { status: 200 });
  }
}
