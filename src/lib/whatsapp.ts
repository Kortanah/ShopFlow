import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
import { runAgent } from "@/lib/agent";

// ── Signature verification (Meta X-Hub-Signature-256) ───────────────────────

export function verifyWebhookSignature(rawBody: string, signatureHeader: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET || "shopflow-demo-secret";
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const given = signatureHeader.slice("sha256=".length);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(given, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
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

// ── Outbound (simulated provider delivery states) ───────────────────────────

export async function sendOutbound(opts: {
  shopId: string;
  conversationId: string;
  role: "agent" | "owner";
  body: string;
  meta?: Record<string, unknown>;
}) {
  const message = await db.message.create({
    data: {
      conversationId: opts.conversationId,
      role: opts.role,
      content: opts.body,
      meta: JSON.stringify({ delivery: "sent", ...(opts.meta ?? {}) }),
    },
  });
  const outbound = await db.outboundMessage.create({
    data: {
      shopId: opts.shopId,
      conversationId: opts.conversationId,
      provider: "simulated",
      providerMessageId: `sim.${randomUUID()}`,
      state: "sent",
      body: opts.body,
    },
  });
  // simulated provider callbacks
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
}): Promise<InboundResult> {
  // 1. Durable, idempotent inbox: store before processing
  const event = await db.whatsappEvent.upsert({
    where: { providerMessageId: opts.providerMessageId },
    create: {
      shopId: opts.shopId,
      providerMessageId: opts.providerMessageId,
      payload: opts.rawPayload,
      status: "received",
    },
    update: {},
  });
  if (event.status === "processed" || event.status === "duplicate") {
    return { conversationId: "", status: "duplicate" };
  }

  // 2. Conversation (matched by normalized phone)
  const digits = normalizePhone(opts.customerPhone);
  let conversation = await db.conversation.findFirst({
    where: { shopId: opts.shopId, customerPhone: { contains: digits.slice(-9) }, channel: "whatsapp" },
  });
  if (!conversation) {
    conversation = await db.conversation.create({
      data: {
        shopId: opts.shopId,
        customerName: opts.customerName || "Customer",
        customerPhone: opts.customerPhone,
        channel: "whatsapp",
        status: "agent",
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
    meta: { trace: run.trace, handoff: run.handoff },
  });
  await db.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });
  await markProcessed(event.id);
  return { conversationId: conversation.id, status: "agent_replied", agentReply: run.reply };
}

async function markProcessed(eventId: string) {
  await db.whatsappEvent.update({ where: { id: eventId }, data: { status: "processed" } });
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
