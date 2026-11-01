import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";

/**
 * Telegram channel support (Bot API).
 * Owners connect a bot from @BotFather; Telegram delivers updates to our webhook
 * with a secret-token header that maps the update to exactly one shop.
 * Without a real token the same pipeline runs through the built-in simulator.
 */

// ── Webhook secret → shop resolution ────────────────────────────────────────

function safeEqual(a: string, b: string) {
  const ha = createHmac("sha256", "sf-tg").update(a).digest();
  const hb = createHmac("sha256", "sf-tg").update(b).digest();
  return ha.length === hb.length && timingSafeEqual(ha, hb);
}

/** Resolve the shop from the X-Telegram-Bot-Api-Secret-Token header. */
export async function findShopForTelegramSecret(secretHeader: string | null) {
  if (!secretHeader) return null;
  const shops = await db.shop.findMany({ where: { telegramStatus: "connected" } });
  return shops.find((s) => s.telegramWebhookSecret && safeEqual(s.telegramWebhookSecret, secretHeader)) ?? null;
}

// ── Inbound update parsing ──────────────────────────────────────────────────

export type TelegramInbound = {
  chatId: string;
  phone: string; // E.164-ish identifier we key conversations on
  name: string;
  text: string;
  providerMessageId: string;
};

export function extractTelegramMessage(update: any): TelegramInbound | null {
  try {
    const msg = update?.message ?? update?.edited_message;
    if (!msg || msg.chat?.type === "channel") return null;
    const text = String(msg.text ?? msg.caption ?? "").trim();
    if (!text) return null; // stickers/photos etc. acknowledged but not handled in v1
    const from = msg.from ?? {};
    const chat = msg.chat ?? {};
    const phone = chat.username
      ? `tg:@${chat.username}`
      : `tg:${chat.id ?? from.id ?? randomUUID()}`;
    return {
      chatId: String(chat.id ?? from.id ?? ""),
      phone,
      name: String([from.first_name, from.last_name].filter(Boolean).join(" ") || chat.title || "Telegram customer"),
      text,
      providerMessageId: `tg.${msg.message_id}.${chat.id ?? from.id ?? 0}`,
    };
  } catch {
    return null;
  }
}

// ── Outbound ────────────────────────────────────────────────────────────────

export type TelegramSendResult =
  | { ok: true; provider: "telegram"; providerMessageId: string }
  | { ok: false; provider: "simulated" | "telegram"; error?: string };

/** Send a message to a Telegram chat. Falls back gracefully when no token is set. */
export async function sendTelegramMessage(opts: {
  botToken: string | null;
  chatId: string;
  text: string;
}): Promise<TelegramSendResult> {
  if (!opts.botToken) return { ok: false, provider: "simulated", error: "no-token" };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`https://api.telegram.org/bot${opts.botToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: opts.chatId, text: opts.text }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok && data?.result?.message_id) {
      return { ok: true, provider: "telegram", providerMessageId: String(data.result.message_id) };
    }
    return { ok: false, provider: "telegram", error: String(data?.description ?? `HTTP ${res.status}`) };
  } catch (err) {
    return { ok: false, provider: "telegram", error: err instanceof Error ? err.message : "network error" };
  }
}

/** Where the owner should point their bot's webhook. */
export function telegramWebhookUrl() {
  return "/api/public/telegram/webhook";
}

/** Simulator: fabricate a Telegram-style update without a real bot. */
export function simulateTelegramUpdate(opts: { from: string; name: string; text: string }) {
  const chatId = 900_000_000 + Math.floor(Math.random() * 99_999_999);
  const messageId = Math.floor(100_000 + Math.random() * 899_999);
  return {
    update_id: Math.floor(100_000_000 + Math.random() * 899_999_999),
    message: {
      message_id: messageId,
      from: { id: chatId, is_bot: false, first_name: opts.name, username: opts.from.replace(/[^a-z0-9_]/gi, "") || `guest${chatId % 1000}` },
      chat: { id: chatId, type: "private", first_name: opts.name },
      date: Math.floor(Date.now() / 1000),
      text: opts.text,
    },
  };
}
