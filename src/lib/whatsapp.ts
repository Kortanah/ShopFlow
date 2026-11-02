import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
import { runAgent } from "@/lib/agent";
import { sendTelegramMessage } from "@/lib/telegram";
import { decryptSecret } from "@/lib/crypto";

// ── Signature verification (Meta X-Hub-Signature-256) ───────────────────────

export function verifyWebhookSignature(rawBody: string, signatureHeader: string | null, extraSecret?: string | null): boolean {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const secrets = [process.env.WHATSAPP_APP_SECRET || "shopflow-demo-secret", extraSecret ?? null].filter(Boolean) as string[];
  const given = signatureHeader.slice("sha256=".length);
  return secrets.some((secret) => {
    const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
    const a = Buffer.from(expected, "hex");
    const b = Buffer.from(given, "hex");
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

export function extractInboundMessage(payload: any): { phone: string; name: string; text: string; providerMessageId: string } | null {
  try {
    const entry = payload?.entry?.[0];
    const change = entry?.changes?.[0];
    const value = change?.value;
    const msg = value?.messages?.[0];
    if (!msg) return null;
    if (msg.type !== "text" && !msg.text?.body) return null;
    const contact = value?.contacts?.[0];
    return {
      phone: String(msg.from ?? ""),
      name: String(contact?.profile?.name ?? "Customer"),
      text: String(msg.text?.body ?? ""),
      providerMessageId: String(msg.id ?? `wamid.${randomUUID()}`),
    };
  } catch {
    return null;
  }
}

function normalizePhone(phone: string) {
  return phone.replace(/[^0-9]/g, "");
}

/** v1: one WhatsApp number per deployment — resolve by `to`, else first connected shop. */
export async function findShopForInbound(payload: any) {
  const to = payload?.entry?.[0]?.changes?.[0]?.value?.metadata?.display_phone_number;
  const digits = to ? normalizePhone(String(to)) : "";
  if (digits) {
    const shops = await db.shop.findMany({ where: { whatsappStatus: "connected" } });
    const match = shops.find((s) => normalizePhone(s.whatsappNumber ?? "").endsWith(digits.slice(-9)));
    if (match) return match;
  }
  return db.shop.findFirst({ where: { whatsappStatus: "connected" } });
}

// ── Meta Cloud API (real connection) ────────────────────────────────────────

const GRAPH = "https://graph.facebook.com/v21.0";

export type WhatsAppVerification =
  | { ok: true; phoneNumberId: string; displayPhone: string; verifiedName: string; quality?: string }
  | { ok: false; error: string };

/** Verify Cloud API credentials against the real Graph API (reads the phone-number node). */
export async function verifyWhatsAppCredentials(opts: { accessToken: string; phoneNumberId: string }): Promise<WhatsAppVerification> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(
      `${GRAPH}/${encodeURIComponent(opts.phoneNumberId)}?fields=id,display_phone_number,verified_name,quality_rating&access_token=${encodeURIComponent(opts.accessToken)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    const data = await res.json().catch(() => null);
    if (res.ok && data?.id) {
      return {
        ok: true,
        phoneNumberId: String(data.id),
        displayPhone: String(data.display_phone_number ?? ""),
        verifiedName: String(data.verified_name ?? "WhatsApp number"),
        quality: data.quality_rating ? String(data.quality_rating) : undefined,
      };
    }
    const err = (data?.error ?? {}) as { message?: string; code?: number };
    if (err.code === 190) {
      return { ok: false, error: "Meta rejected the access token (error 190, expired or invalid). Generate a permanent System User token in Meta Business Settings → Users → System users." };
    }
    const msg = String(err.message ?? `Meta returned HTTP ${res.status}`);
    if (/phone_number_id|invalid parameter/i.test(msg)) {
      return { ok: false, error: "Meta doesn't recognize that Phone Number ID — copy it exactly from your Meta app → WhatsApp → API Setup." };
    }
    return { ok: false, error: msg };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? `Could not reach Meta (${err.message})` : "Could not reach Meta" };
  }
}

/** Send a free-form text reply inside the 24-hour customer service window. */
export async function sendWhatsAppText(opts: { accessToken: string; phoneNumberId: string; to: string; text: string }): Promise<{ ok: boolean; providerMessageId?: string; error?: string }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${GRAPH}/${encodeURIComponent(opts.phoneNumberId)}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${opts.accessToken}` },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: opts.to.replace(/[^0-9]/g, ""),
        type: "text",
        text: { body: opts.text },
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const data = await res.json().catch(() => null);
    if (res.ok && data?.messages?.[0]?.id) return { ok: true, providerMessageId: String(data.messages[0].id) };
    const err = (data?.error ?? {}) as { message?: string };
    return { ok: false, error: String(err.message ?? `Meta returned HTTP ${res.status}`) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "network error" };
  }
}

// ── Outbound (per-channel delivery + simulated provider states) ─────────

export async function sendOutbound(opts: {
  shopId: string;
  conversationId: string;
  role: "agent" | "owner";
  body: string;
  channel?: string;
  meta?: Record<string, unknown>;
}) {
  const channel = opts.channel ?? "whatsapp";

  // Resolve the conversation for channel + provider addressing
  const conversation = await db.conversation.findUnique({ where: { id: opts.conversationId } });

  let provider = "simulated";
  let providerMessageId: string | null = `sim.${randomUUID()}`;
  let state = "sent";
  const deliveryMeta: Record<string, unknown> = { delivery: "sent" };

  if ((channel === "telegram" || channel === "whatsapp") && conversation && !conversation.simulated) {
    const shop = await db.shop.findUnique({ where: { id: opts.shopId } });
    // vault: stored credentials are encrypted at rest — decrypt for delivery, never log them
    const telegramToken = await decryptSecret(shop?.telegramBotToken ?? null);
    const waToken = await decryptSecret(shop?.waAccessToken ?? null);
    if (channel === "telegram") {
      const chatId = conversation.customerPhone.startsWith("tg:") ? conversation.customerPhone.replace("tg:@", "@").replace("tg:", "") : conversation.customerPhone;
      const sent = await sendTelegramMessage({
        botToken: telegramToken,
        chatId,
        text: opts.body,
      });
      if (sent.ok) {
        provider = "telegram";
        providerMessageId = sent.providerMessageId;
      } else if (sent.provider === "telegram") {
        // A real token is configured but delivery failed — keep the durable record honest.
        provider = "telegram";
        providerMessageId = null;
        state = "failed";
        deliveryMeta.delivery = "failed";
        deliveryMeta.error = sent.error;
      }
      // provider === "simulated" (no token) → sandbox delivery states below
    } else if (waToken && shop?.waPhoneNumberId) {
      // Real Meta Cloud API delivery for webhook conversations (24h service window).
      const sent = await sendWhatsAppText({
        accessToken: waToken,
        phoneNumberId: shop.waPhoneNumberId,
        to: conversation.customerPhone,
        text: opts.body,
      });
      if (sent.ok) {
        provider = "whatsapp-cloud";
        providerMessageId = sent.providerMessageId ?? null;
      } else {
        provider = "whatsapp-cloud";
        providerMessageId = null;
        state = "failed";
        deliveryMeta.delivery = "failed";
        deliveryMeta.error = sent.error;
      }
    }
  }

  const message = await db.message.create({
    data: {
      conversationId: opts.conversationId,
      role: opts.role,
      content: opts.body,
      meta: JSON.stringify({ ...deliveryMeta, ...(opts.meta ?? {}) }),
    },
  });
  const outbound = await db.outboundMessage.create({
    data: {
      shopId: opts.shopId,
      conversationId: opts.conversationId,
      provider,
      providerMessageId,
      state,
      body: opts.body,
    },
  });

  // simulated provider callbacks (real Telegram sends confirm via webhook instead)
  if (state === "sent") {
    setTimeout(async () => {
      try {
        await db.outboundMessage.update({ where: { id: outbound.id }, data: { state: "delivered" } });
        await patchMessageDelivery(message.id, "delivered");
      } catch { /* noop */ }
    }, 1400);
    setTimeout(async () => {
      try {
        await patchMessageDelivery(message.id, "read");
      } catch { /* noop */ }
    }, 3800);
  }
  return message;
}

async function patchMessageDelivery(messageId: string, state: string) {
  const msg = await db.message.findUnique({ where: { id: messageId } });
  if (!msg) return;
  let meta: Record<string, unknown> = {};
  try {
    meta = msg.meta ? JSON.parse(msg.meta) : {};
  } catch { /* keep {} */ }
  meta.delivery = state;
  await db.message.update({ where: { id: messageId }, data: { meta: JSON.stringify(meta) } });
}

// ── Inbound pipeline (shared by real webhook + simulator) ───────────────────

export type InboundResult = {
  conversationId: string;
  status: "duplicate" | "agent_replied" | "needs_owner" | "owner_mode" | "agent_off" | "stored";
  agentReply?: string;
};

export async function processInbound(opts: {
  shopId: string;
  customerPhone: string;
  customerName: string;
  text: string;
  providerMessageId: string;
  rawPayload: string;
  viaWebhook: boolean;
  channel?: "whatsapp" | "telegram";
}): Promise<InboundResult> {
  const channel = opts.channel ?? "whatsapp";

  // 1. Durable, idempotent inbox: store before processing
  const event = await db.channelEvent.upsert({
    where: { providerMessageId: opts.providerMessageId },
    create: {
      shopId: opts.shopId,
      channel,
      providerMessageId: opts.providerMessageId,
      payload: opts.rawPayload,
      status: "received",
    },
    update: {},
  });
  if (event.status === "processed" || event.status === "duplicate") {
    return { conversationId: "", status: "duplicate" };
  }

  // 2. Conversation (matched by normalized phone within the channel)
  const digits = normalizePhone(opts.customerPhone);
  let conversation = await db.conversation.findFirst({
    where: { shopId: opts.shopId, customerPhone: { contains: digits ? digits.slice(-9) : opts.customerPhone.slice(-16) }, channel },
  });
  if (!conversation) {
    conversation = await db.conversation.create({
      data: {
        shopId: opts.shopId,
        customerName: opts.customerName || "Customer",
        customerPhone: opts.customerPhone,
        channel,
        status: "agent",
        simulated: !opts.viaWebhook,
      },
    });
  }

  // 3. Store the customer message
  await db.message.create({
    data: { conversationId: conversation.id, role: "customer", content: opts.text },
  });
  await db.conversation.update({
    where: { id: conversation.id },
    data: { lastMessageAt: new Date(), unreadForOwner: { increment: 1 } },
  });

  const fresh = await db.conversation.findUnique({ where: { id: conversation.id }, include: { shop: { include: { agentProfile: true } } } });
  if (!fresh) throw new Error("conversation lost");

  // 4. Agent decides whether to answer
  if (fresh.status === "owner") {
    await markProcessed(event.id);
    return { conversationId: conversation.id, status: "owner_mode" };
  }
  if (fresh.status === "needs_owner") {
    await markProcessed(event.id);
    return { conversationId: conversation.id, status: "needs_owner" };
  }
  if (!fresh.shop.agentProfile?.enabled) {
    await markProcessed(event.id);
    return { conversationId: conversation.id, status: "agent_off" };
  }

  // 5. Run the agent
  const run = await runAgent(fresh.shopId, conversation.id);
  await sendOutbound({
    shopId: fresh.shopId,
    conversationId: conversation.id,
    role: "agent",
    body: run.reply,
    channel,
    meta: { trace: run.trace, handoff: run.handoff },
  });
  await db.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });
  await markProcessed(event.id);
  return { conversationId: conversation.id, status: "agent_replied", agentReply: run.reply };
}

async function markProcessed(eventId: string) {
  await db.channelEvent.update({ where: { id: eventId }, data: { status: "processed" } });
}

/** Simulator: fabricate a Meta-style inbound event without a real WhatsApp connection. */
export async function simulateInbound(shopId: string, from: string, name: string, text: string) {
  const providerMessageId = `sim.${randomUUID()}`;
  const payload = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "SIMULATED",
        changes: [
          {
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "15550142", phone_number_id: "SIMULATED" },
              contacts: [{ profile: { name }, wa_id: from.replace(/[^0-9]/g, "") }],
              messages: [{ from, id: providerMessageId, timestamp: String(Math.floor(Date.now() / 1000)), text: { body: text }, type: "text" }],
            },
            field: "messages",
          },
        ],
      },
    ],
  };
  return processInbound({
    shopId,
    customerPhone: from,
    customerName: name,
    text,
    providerMessageId,
    rawPayload: JSON.stringify(payload),
    viaWebhook: false,
  });
}

/** Simulator for the Telegram channel — same durable pipeline, tagged telegram. */
export async function simulateTelegramInbound(shopId: string, from: string, name: string, text: string) {
  const update = {
    update_id: Math.floor(100_000_000 + Math.random() * 899_999_999),
    message: {
      message_id: Math.floor(100_000 + Math.random() * 899_999),
      from: { id: 900_000_001, is_bot: false, first_name: name },
      chat: { id: 900_000_001, type: "private", first_name: name },
      date: Math.floor(Date.now() / 1000),
      text,
    },
  };
  void from;
  return processInbound({
    shopId,
    customerPhone: `tg:900000001`,
    customerName: name,
    text,
    providerMessageId: `tg.${update.message.message_id}.${update.message.chat.id}`,
    rawPayload: JSON.stringify(update),
    viaWebhook: false,
    channel: "telegram",
  });
}
