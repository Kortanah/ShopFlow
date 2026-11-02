import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { verifyTelegramToken, setTelegramWebhook, deleteTelegramWebhook } from "@/lib/telegram";
import { verifyWhatsAppCredentials } from "@/lib/whatsapp";
import { isKnownCountry, isKnownCurrency } from "@/lib/locale";
import { publicOrigin } from "@/lib/origin";
import { encryptSecret, decryptSecret, reEncryptSecret } from "@/lib/crypto";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const shop = await db.shop.findUnique({
    where: { id: ctx.shop.id },
    include: {
      products: { orderBy: { sortOrder: "asc" } },
      agentProfile: true,
      flows: true,
      sheets: { include: { rows: true } },
      members: { include: { user: { select: { name: true, email: true } } } },
    },
  });
  if (!shop) return jsonError("Shop not found.", 404);
  // Secrets never leave the server — clients get is-set flags instead.
  const { telegramBotToken: _t, telegramWebhookSecret: _s, waAccessToken: _at, waAppSecret: _as, whatsappVerifyToken: _vt, ...safeShop } = shop;
  return Response.json({ shop: { ...safeShop, telegramTokenSet: Boolean(_t), whatsappTokenSet: Boolean(_at), waAppSecretSet: Boolean(_as), verifyTokenSet: Boolean(_vt) } });
}

export async function PATCH(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");

  const waDigits = (v: string) => v.replace(/[^0-9]/g, "");
  const data: Record<string, unknown> = {};
  for (const key of ["name", "tagline", "about", "address", "hours", "accent", "currency", "country"] as const) {
    if (body[key] !== undefined) data[key] = String(body[key]);
  }
  if (typeof body.published === "boolean") data.published = body.published;

  // Country / currency are validated against the shared locale tables; an empty
  // country clears it. Currency is stored upper-cased (ISO 4217 style).
  if (data.currency !== undefined) {
    const code = String(data.currency).trim().toUpperCase();
    if (!isKnownCurrency(code)) return jsonError("That currency isn't in our list — pick one from the dropdown.");
    data.currency = code;
  }
  if (data.country !== undefined) {
    const iso = String(data.country).trim().toUpperCase();
    if (!iso) data.country = null;
    else if (!isKnownCountry(iso)) return jsonError("That country isn't in our list — pick one from the dropdown.");
    else data.country = iso;
  }

  if (body.action === "connect_whatsapp") {
    // simple connect: number only (sandbox delivery) — used by onboarding & quick setup
    const digits = waDigits(String(body.whatsappNumber ?? ""));
    if (digits.length < 8 || digits.length > 15) {
      return jsonError("Enter the number in international format, e.g. +1 555 014 2266 (8–15 digits).");
    }
    data.whatsappNumber = String(body.whatsappNumber).trim();
    data.whatsappStatus = "connected";
    data.whatsappEnabled = true;
  }

  if (body.action === "connect_whatsapp_real") {
    // guided connect: real Meta WhatsApp Cloud API credentials, verified against Graph
    const accessToken = String(body.accessToken ?? "").trim();
    const phoneNumberId = String(body.phoneNumberId ?? "").trim();
    const wabaId = String(body.wabaId ?? "").trim();
    const appSecret = String(body.appSecret ?? "").trim();
    if (!accessToken) return jsonError("Paste your WhatsApp access token — Meta Business Settings → Users → System users → generate a permanent token.");
    if (!/^\d{3,25}$/.test(phoneNumberId)) return jsonError("Enter the Phone Number ID — the numeric ID shown under WhatsApp → API Setup in your Meta app.");
    const v = await verifyWhatsAppCredentials({ accessToken, phoneNumberId });
    if (!v.ok) return jsonError(v.error);
    const current = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { whatsappVerifyToken: true } });
    data.waAccessToken = await encryptSecret(accessToken); // vault: encrypted at rest
    data.waPhoneNumberId = v.phoneNumberId;
    if (wabaId) data.waBusinessAccountId = wabaId;
    if (appSecret) data.waAppSecret = await encryptSecret(appSecret);
    if (v.displayPhone) data.whatsappNumber = v.displayPhone;
    data.whatsappStatus = "connected";
    data.whatsappEnabled = true;
    data.whatsappVerifyToken = current?.whatsappVerifyToken
      ? await reEncryptSecret(current.whatsappVerifyToken) // legacy plaintext gets upgraded on touch
      : await encryptSecret(`sf-${randomUUID().replace(/-/g, "")}`);
  }

  if (body.action === "disconnect_whatsapp") {
    data.whatsappStatus = "disconnected";
    data.waAccessToken = null;
    data.waPhoneNumberId = null;
    data.waAppSecret = null;
  }

  if (body.action === "connect_telegram") {
    const token = String(body.botToken ?? "").trim();
    if (!/^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(token)) {
      return jsonError("That doesn't look like a BotFather token — it should look like 123456789:AAH… (send /token to your bot in @BotFather to copy it).");
    }
    // real validation against Telegram's API before anything is saved
    const v = await verifyTelegramToken(token);
    if (!v.ok) return jsonError(`Telegram rejected this token — ${v.error}`);
    const webhookSecretPlain = `sf-${randomUUID().replace(/-/g, "")}`;
    data.telegramBotToken = await encryptSecret(token); // vault: encrypted at rest
    data.telegramBotUsername = v.bot.username; // authoritative — straight from Telegram
    data.telegramWebhookSecret = await encryptSecret(webhookSecretPlain);
    data.telegramStatus = "connected";
    data.telegramEnabled = true;

    // register the receiver webhook when this deployment is publicly reachable
    const origin = publicOrigin(req);
    const webhook = origin
      ? await setTelegramWebhook(token, `${origin}/api/public/telegram/webhook`, webhookSecretPlain)
      : { ok: false, note: "This app isn't on a public HTTPS address yet, so the webhook wasn't registered. Open the app on its public domain and reconnect, or set it manually with @BotFather → /setwebhook." };

    const shop = await db.shop.update({ where: { id: ctx.shop.id }, data, include: { products: { orderBy: { sortOrder: "asc" } } } });
    const { telegramBotToken: _t, telegramWebhookSecret: _s, waAccessToken: _at, waAppSecret: _as, whatsappVerifyToken: _vt, ...safeShop } = shop;
    return Response.json({
      shop: { ...safeShop, telegramTokenSet: Boolean(_t), whatsappTokenSet: Boolean(_at), waAppSecretSet: Boolean(_as), verifyTokenSet: Boolean(_vt) },
      telegram: { botName: v.bot.firstName, botUsername: v.bot.username, webhookSet: webhook.ok, webhookNote: webhook.note },
    });
  }

  if (body.action === "disconnect_telegram") {
    const current = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { telegramBotToken: true } });
    const storedToken = await decryptSecret(current?.telegramBotToken ?? null);
    if (storedToken) await deleteTelegramWebhook(storedToken);
    data.telegramStatus = "disconnected";
    data.telegramBotToken = null;
    data.telegramWebhookSecret = "";
  }

  if (body.action === "toggle_channel") {
    const channel = body.channel === "telegram" ? "telegram" : "whatsapp";
    const enabled = Boolean(body.enabled);
    const current = await db.shop.findUnique({
      where: { id: ctx.shop.id },
      select: { whatsappStatus: true, whatsappNumber: true, telegramStatus: true, telegramBotUsername: true },
    });
    if (channel === "whatsapp") {
      if (enabled && (current?.whatsappStatus !== "connected" || !current?.whatsappNumber)) {
        return jsonError("Connect WhatsApp first — the button shows up on your mini shop once a number is connected.");
      }
      data.whatsappEnabled = enabled;
    } else {
      if (enabled && (current?.telegramStatus !== "connected" || !current?.telegramBotUsername)) {
        return jsonError("Connect your Telegram bot first — then you can show it on the mini shop.");
      }
      data.telegramEnabled = enabled;
    }
  }

  if (body.action === "change_slug") {
    // The subdomain is permanent for owners — picked once at onboarding.
    // Only a platform admin can rename it (via /api/admin/shops/[id]).
    return jsonError("Your web address is permanent — only a ShopFlow platform admin can change it.", 403);
  }

  const shop = await db.shop.update({ where: { id: ctx.shop.id }, data, include: { products: { orderBy: { sortOrder: "asc" } } } });
  const { telegramBotToken: _t, telegramWebhookSecret: _s, waAccessToken: _at, waAppSecret: _as, whatsappVerifyToken: _vt, ...safeShop } = shop;
  return Response.json({ shop: { ...safeShop, telegramTokenSet: Boolean(_t), whatsappTokenSet: Boolean(_at), waAppSecretSet: Boolean(_as), verifyTokenSet: Boolean(_vt) } });
}
