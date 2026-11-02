import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/locale";
import { runAgent } from "@/lib/agent";
import { sendTelegramMessage } from "@/lib/telegram";
import { decryptSecret } from "@/lib/crypto";

// ── Signature verification (Meta X-Hub-Signature-256) ───────────────────────

/**
 * Meta signs every webhook with the App Secret of the app that owns the
 * subscription. A deployment can legitimately have several: the platform Meta
 * app (admin panel), per-shop secrets, or the env fallback. Any match accepts.
 */
export function verifyWebhookSignature(rawBody: string, signatureHeader: string | null, extraSecrets?: (string | null | undefined)[]): boolean {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const secrets = [process.env.WHATSAPP_APP_SECRET || "shopflow-demo-secret", ...(extraSecrets ?? [])].filter(
    (s): s is string => Boolean(s)
  );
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

/**
 * Normalize a phone for matching: digits only, leading zeros stripped (some
 * countries/entries keep a trunk "0" inside the display number, e.g.
 * "+32 077 65 66 66" vs Meta's "+3277656666" — after stripping, both tails match).
 */
function phoneTailKey(phone: string, tail = 8): string {
  const digits = normalizePhone(phone).replace(/^0+/, "");
  return digits.slice(-tail);
}

/**
 * Resolve which shop a Meta webhook belongs to, in order of certainty:
 *  1. exact Phone Number ID match (the webhook carries `metadata.phone_number_id`)
 *  2. display phone tail match (tolerant of leading zeros / spacing)
 *  3. the only connected shop that can actually deliver (has real credentials)
 *  4. any connected shop
 */
export async function findShopForInbound(payload: any) {
  const meta = payload?.entry?.[0]?.changes?.[0]?.value?.metadata;
  const shops = await db.shop.findMany({ where: { whatsappStatus: "connected" } });
  if (!shops.length) return null;

  const phoneNumberId = String(meta?.phone_number_id ?? "");
  if (phoneNumberId) {
    const byId = shops.find((s) => s.waPhoneNumberId === phoneNumberId);
    if (byId) return byId;
  }

  const to = String(meta?.display_phone_number ?? "");
  if (to) {
    const tail = phoneTailKey(to);
    const match = shops.find((s) => phoneTailKey(s.whatsappNumber ?? "") === tail);
    if (match) return match;
  }

  return shops.find((s) => Boolean(s.waAccessToken && s.waPhoneNumberId)) ?? shops[0];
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

/** Human guidance for Meta's most common Cloud API rejections. */
function explainMetaError(message: string): string {
  if (/(#131030|not in allowed list)/i.test(message)) {
    return `${message} — Your WhatsApp app is in development mode: add the customer's number under Meta → WhatsApp → API Setup → "To" allow list, or switch the app to Live mode, and replies will deliver.`;
  }
  if (/(#131047|re-engagement message)/i.test(message)) {
    return `${message} — Outside the 24-hour service window only approved template messages can start a new conversation.`;
  }
  if (/(#131026|#131049|message failed to send)/i.test(message)) {
    return `${message} — Meta blocked this recipient; ask the customer to message you first, then reply within 24 hours.`;
  }
  return message;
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
    return { ok: false, error: explainMetaError(String(err.message ?? `Meta returned HTTP ${res.status}`)) };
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
  // Resolve the conversation first — the conversation owns the channel. Test
  // chats (channel "test") and anything without a real customer address stay in
  // the sandbox: they must never attempt a real provider delivery.
  const conversation = await db.conversation.findUnique({ where: { id: opts.conversationId } });
  const channel = opts.channel ?? conversation?.channel ?? "whatsapp";

  let provider = "simulated";
  let providerMessageId: string | null = `sim.${randomUUID()}`;
  let state = "sent";
  const deliveryMeta: Record<string, unknown> = { delivery: "sent" };

  const dialable = channel === "telegram" || normalizePhone(conversation?.customerPhone ?? "").length >= 8;
  if ((channel === "telegram" || channel === "whatsapp") && conversation && !conversation.simulated && dialable) {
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
      error: typeof deliveryMeta.error === "string" ? deliveryMeta.error : null,
    },
  });

  // Simulated-provider receipts only — real providers confirm delivery via
  // webhook status callbacks (see applyStatusUpdate), never by timer.
  if (state === "sent" && provider === "simulated") {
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

/**
 * Real delivery receipts: Meta posts status updates (sent/delivered/read/failed)
 * for every outbound message. Apply them to the outbound + message records.
 */
export async function applyStatusUpdate(payload: any): Promise<boolean> {
  try {
    const statuses = payload?.entry?.[0]?.changes?.[0]?.value?.statuses;
    if (!Array.isArray(statuses) || !statuses.length) return false;
    for (const st of statuses) {
      const providerMessageId = String(st?.id ?? "");
      const status = String(st?.status ?? "");
      if (!providerMessageId || !status) continue;
      const outbound = await db.outboundMessage.findFirst({ where: { providerMessageId } });
      if (!outbound) continue;
      const state = ["delivered", "read", "failed"].includes(status) ? status : "sent";
      const errMsg = st?.errors?.[0]?.message ? String(st.errors[0].message) : null;
      await db.outboundMessage.update({
        where: { id: outbound.id },
        data: { state, ...(errMsg ? { error: errMsg } : {}) },
      }).catch(() => {});
      const msg = await db.message.findFirst({
        where: { conversationId: outbound.conversationId, content: outbound.body },
        orderBy: { createdAt: "desc" },
      });
      if (msg) await patchMessageDelivery(msg.id, state);
    }
    return true;
  } catch {
    return false;
  }
}

// ── Inbound pipeline (shared by the real webhook) ───────────────────────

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

  // 5. Run the agent — every inbound message gets a reply. If the agent itself
  // fails, the customer still gets an honest fallback (never silence), and the
  // event records why so the owner can see it in Integrations.
  let run: Awaited<ReturnType<typeof runAgent>>;
  try {
    run = await runAgent(fresh.shopId, conversation.id);
  } catch (err) {
    console.error("[inbound] agent run failed", err);
    const fallback = await fallbackReply(fresh.shopId);
    await db.channelEvent
      .update({ where: { id: event.id }, data: { error: `Agent run failed: ${err instanceof Error ? err.message : "unknown"}` } })
      .catch(() => {});
    await sendOutbound({ shopId: fresh.shopId, conversationId: conversation.id, role: "agent", body: fallback, channel, meta: { agentError: true } });
    await db.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });
    await markProcessed(event.id);
    return { conversationId: conversation.id, status: "agent_replied", agentReply: fallback };
  }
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

/** Last-resort reply built from REAL shop data — used only when the agent itself errors out. */
async function fallbackReply(shopId: string): Promise<string> {
  const shop = await db.shop.findUnique({
    where: { id: shopId },
    include: { products: { where: { active: true }, take: 2, orderBy: { sortOrder: "asc" } }, agentProfile: true },
  });
  if (!shop) return "Thanks for your message! The shop owner will get back to you shortly.";
  const products = shop.products.map((p) => `• ${p.name} — ${formatMoney(p.price, shop.currency)}`);
  return [
    shop.agentProfile?.greeting || `Hi! Thanks for messaging ${shop.name}.`,
    products.length ? `A few things we offer right now:\n${products.join("\n")}` : "",
    "I'm having a brief technical hiccup, so a human will confirm anything else — one moment!",
  ]
    .filter(Boolean)
    .join("\n\n");
}
