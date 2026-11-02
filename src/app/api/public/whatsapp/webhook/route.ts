import { db } from "@/lib/db";
import {
  applyStatusUpdate,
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
 * The agent run happens in the background — Meta gets its 200 within
 * milliseconds, so it never times out and never re-delivers the same message.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    await logWebhookFailure(null, null, "Unparseable payload — not JSON");
    return new Response("Bad payload", { status: 400 });
  }

  // Resolve the shop first so its own app secret can verify the signature
  // (each connected shop brings its own Meta app / credentials — stored encrypted).
  const shop = await findShopForInbound(payload);
  const appSecret = await decryptSecret(shop?.waAppSecret ?? null);
  if (!verifyWebhookSignature(raw, signature, appSecret)) {
    await logWebhookFailure(
      shop?.id ?? null,
      null,
      shop?.waAppSecret
        ? "Webhook signature check failed — the App Secret stored for this shop doesn't match the Meta app that sent the event."
        : "Webhook signature check failed — this shop has no App Secret stored. Reconnect WhatsApp and paste the App Secret to authenticate incoming messages."
    );
    return Response.json({ ok: true, dropped: "bad-signature" });
  }

  const inbound = extractInboundMessage(payload);
  if (!inbound) {
    // delivery receipts (sent/delivered/read/failed) — apply them, then ack
    const wasStatus = await applyStatusUpdate(payload);
    return Response.json({ ok: true, ignored: !wasStatus, statusUpdate: wasStatus });
  }

  if (!shop) {
    await logWebhookFailure(null, inbound.providerMessageId, "No connected shop matches this inbound message — check the WhatsApp number on your shops.");
    return Response.json({ ok: true, dropped: "no-shop" });
  }

  // Respond to Meta immediately; run the durable inbox + agent in the background.
  void processInbound({
    shopId: shop.id,
    customerPhone: inbound.phone,
    customerName: inbound.name,
    text: inbound.text,
    providerMessageId: inbound.providerMessageId,
    rawPayload: raw,
    viaWebhook: true,
  }).catch(async (err) => {
    console.error("[webhook] processing failed", err);
    // Event stays in the durable inbox; mark it failed with the reason so the
    // owner (and the admin Events tab) can see exactly why nothing was replied.
    await db.channelEvent
      .updateMany({
        where: { providerMessageId: inbound.providerMessageId, status: { not: "processed" } },
        data: { status: "failed", error: err instanceof Error ? err.message : "Processing failed" },
      })
      .catch(() => {});
  });

  return Response.json({ ok: true });
}

async function logWebhookFailure(shopId: string | null, providerMessageId: string | null, error: string) {
  console.error("[webhook]", error);
  await db.channelEvent
    .create({
      data: {
        shopId,
        channel: "whatsapp",
        providerMessageId: providerMessageId ?? `err.${Date.now()}`,
        payload: "",
        status: "failed",
        error,
      },
    })
    .catch(() => {});
}
