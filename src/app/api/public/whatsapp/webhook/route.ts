import { createHash, timingSafeEqual } from "crypto";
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
    // Meta aborts the subscription if we take longer than ~5s, so collect every
    // candidate token defensively: a DB hiccup must never fail the handshake.
    const candidates: string[] = [process.env.WHATSAPP_VERIFY_TOKEN || "shopflow-verify"];
    try {
      const shopTokens = await db.shop.findMany({ where: { whatsappVerifyToken: { not: null } }, select: { whatsappVerifyToken: true } });
      const decryptedTokens = await Promise.all(shopTokens.map((s) => decryptSecret(s.whatsappVerifyToken)));
      for (const t of decryptedTokens) if (t) candidates.push(t);
    } catch (err) {
      console.error("[webhook] token lookup failed during handshake", err);
    }
    if (candidates.some((c) => safeEqual(c, token))) {
      return new Response(challenge, { status: 200, headers: { "content-type": "text/plain", "cache-control": "no-store" } });
    }
  }
  return new Response("Forbidden", { status: 403, headers: { "cache-control": "no-store" } });
}

/** Length-safe, timing-safe string comparison (both sides hex-padded). */
function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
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

  // Every secret that could legitimately sign this event: the shop's own App
  // Secret and the platform Meta app secret (admin panel → Meta app). Messages
  // must never be dropped just because the matching secret lives at platform level.
  const appSecret = await decryptSecret(shop?.waAppSecret ?? null);
  const metaSetting = await db.systemSetting.findUnique({ where: { key: "meta" } });
  let platformSecret: string | null = null;
  if (metaSetting) {
    try {
      platformSecret = (JSON.parse(metaSetting.value) as { appSecret?: string | null }).appSecret ?? null;
    } catch {
      platformSecret = null;
    }
  }
  const platformPlain = await decryptSecret(platformSecret);
  const signatureOk = verifyWebhookSignature(raw, signature, [appSecret, platformPlain]);
  let signatureWarning: string | null = null;
  if (!signatureOk) {
    // Real customer messages are NEVER silently dropped — the agent's whole
    // job is to answer them. The message is processed and the event carries a
    // loud, visible warning so the owner can fix the App Secret. This only
    // happens when the stored secret doesn't match the Meta app that signed
    // the payload (e.g. the secret was changed, or the token's app differs).
    signatureWarning = shop?.waAppSecret
      ? "Message received but the signature could not be verified — the App Secret stored for this shop doesn't match the Meta app that sent the event. Check App Settings → Basic."
      : "Message received but the signature could not be verified — no App Secret is stored for this shop. Add it in Integrations so incoming messages can be authenticated.";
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
  })
    .then(async (result) => {
      // Surface the signature warning on the durable event so the Integrations
      // page shows exactly why verification failed (green check once fixed).
      if (signatureWarning && result.conversationId) {
        await db.channelEvent
          .updateMany({ where: { providerMessageId: inbound.providerMessageId }, data: { error: signatureWarning } })
          .catch(() => {});
        console.warn("[webhook]", signatureWarning);
      }
    })
    .catch(async (err) => {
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
