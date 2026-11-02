import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";

/**
 * Telegram channel support (Bot API).
 * Owners connect a bot from @BotFather; Telegram delivers updates to our webhook
 * with a secret-token header that maps the update to exactly one shop.
 * Without a real token the same pipeline runs through the built-in simulator.
 */

// ── Real connection (Bot API) ───────────────────────────────────────────────

export type TelegramBotInfo = { id: number; username: string; firstName: string };

/** Validate a BotFather token by calling the real Telegram getMe endpoint. */
export async function verifyTelegramToken(token: string): Promise<{ ok: true; bot: TelegramBotInfo } | { ok: false; error: string }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: controller.signal });
    clearTimeout(timer);
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok && data.result?.username) {
      return {
        ok: true,
        bot: { id: Number(data.result.id), username: String(data.result.username), firstName: String(data.result.first_name ?? "Bot") },
      };
    }
    const description = String(data?.description ?? (res.status === 401 ? "Unauthorized (401) — double-check the token from @BotFather" : `HTTP ${res.status}`));
    return { ok: false, error: description };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? `Could not reach Telegram (${err.message})` : "Could not reach Telegram" };
  }
}

/**
 * Real connection health: getMe + getWebhookInfo + getUpdates in one pass.
 * getUpdates also reveals real chats that already messaged the bot (people who
 * opened the bot before the webhook was set) — used by the owner's test UI.
 */
export async function telegramConnectionCheck(token: string): Promise<{
  ok: boolean;
  error?: string;
  bot?: TelegramBotInfo;
  webhook?: { url: string; pendingUpdates: number; lastErrorMessage: string | null; lastErrorDate: number | null };
  knownChats?: { id: string; name: string }[];
}> {
  const me = await verifyTelegramToken(token);
  if (!me.ok) return { ok: false, error: me.error };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const [hookRes, updRes] = await Promise.all([
      fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`, { signal: controller.signal }),
      fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=10`, { signal: controller.signal }),
    ]);
    clearTimeout(timer);
    const hook = await hookRes.json().catch(() => null);
    const upd = await updRes.json().catch(() => null);
    const knownChats = new Map<string, string>();
    if (upd?.ok && Array.isArray(upd.result)) {
      for (const u of upd.result) {
        const chat = u?.message?.chat;
        if (chat?.id) knownChats.set(String(chat.id), String(chat.first_name ?? chat.title ?? chat.username ?? "Chat"));
      }
    }
    return {
      ok: true,
      bot: me.bot,
      webhook: {
        url: String(hook?.result?.url ?? ""),
        pendingUpdates: Number(hook?.result?.pending_update_count ?? 0),
        lastErrorMessage: hook?.result?.last_error_message ? String(hook.result.last_error_message) : null,
        lastErrorDate: hook?.result?.last_error_date ? Number(hook.result.last_error_date) : null,
      },
      knownChats: [...knownChats.entries()].map(([id, name]) => ({ id, name })),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? `Could not reach Telegram (${err.message})` : "Could not reach Telegram" };
  }
}

/**
 * Point the bot's update webhook at this deployment (with our secret token).
 * Only called with a public HTTPS origin — Telegram rejects other URLs.
 */
export async function setTelegramWebhook(token: string, url: string, secret: string): Promise<{ ok: boolean; note: string }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, secret_token: secret, allowed_updates: ["message", "edited_message"] }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok) return { ok: true, note: "Webhook registered with Telegram — real customer messages will arrive automatically." };
    return { ok: false, note: String(data?.description ?? `Telegram refused the webhook (HTTP ${res.status})`) };
  } catch (err) {
    return { ok: false, note: err instanceof Error ? err.message : "network error" };
  }
}

/** Best-effort webhook removal when a bot is disconnected. */
export async function deleteTelegramWebhook(token: string): Promise<void> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    await fetch(`https://api.telegram.org/bot${token}/deleteWebhook`, { method: "POST", signal: controller.signal });
    clearTimeout(timer);
  } catch {
    // best effort — disconnect proceeds regardless
  }
}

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
  for (const s of shops) {
    const secret = await decryptSecret(s.telegramWebhookSecret); // vault: stored encrypted
    if (secret && safeEqual(secret, secretHeader)) return s;
  }
  return null;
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
