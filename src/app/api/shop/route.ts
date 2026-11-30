import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { verifyTelegramToken, setTelegramWebhook, deleteTelegramWebhook } from "@/lib/telegram";
import { verifyWhatsAppCredentials } from "@/lib/whatsapp";
import { ensureWhatsAppLifecycle } from "@/lib/whatsapp-lifecycle";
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
      products: { where: { deletedAt: null }, orderBy: { sortOrder: "asc" } },
      agentProfile: true,
      flows: true,
      sheets: { include: { rows: true } },
      members: { include: { user: { select: { name: true, email: true } } } },
    },
  });
  if (!shop) return jsonError("Shop not found.", 404);
  // Secrets never leave the server — clients get is-set flags instead.
  const { telegramBotToken: _t, telegramWebhookSecret: _s, waAccessToken: _at, waAppSecret: _as, whatsappVerifyToken: _vt, ...safeShop } = shop;
  return Response.json({
    shop: {
      ...safeShop,
      telegramTokenSet: Boolean(_t),
      whatsappTokenSet: Boolean(_at),
      waAppSecretSet: Boolean(_as),
      verifyTokenSet: Boolean(_vt),
      // the images column is a JSON string — hand clients a real array
      products: shop.products.map((p) => {
        let images: string[] = [];
        try {
          const v = p.images ? JSON.parse(p.images) : [];
          if (Array.isArray(v)) images = v.filter((x) => typeof x === "string");
        } catch { /* keep [] */ }
        if (p.imageUrl && !images.includes(p.imageUrl)) images.unshift(p.imageUrl);
        return { ...p, images };
      }),
    },
  });
}

export async function PATCH(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");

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

  if (body.action === "connect_whatsapp_real") {
    // The only connect path: real Meta WhatsApp Cloud API credentials, verified
    // against the Graph API before anything is saved. A bare number alone can
    // never answer customers — no more half-connected states.
    const accessToken = String(body.accessToken ?? "").trim();
    const phoneNumberId = String(body.phoneNumberId ?? "").trim();
    const wabaId = String(body.wabaId ?? "").trim();
    const appSecret = String(body.appSecret ?? "").trim();
    if (!accessToken) return jsonError("Paste your WhatsApp access token — Meta Business Settings → Users → System users → generate a permanent token.");
    if (!/^\d{3,25}$/.test(phoneNumberId)) return jsonError("Enter the Phone Number ID — the numeric ID shown under WhatsApp → API Setup in your Meta app.");
    if (!appSecret) return jsonError("The App Secret is required — Meta signs every webhook with it; without it incoming messages can't be authenticated. Meta App Settings → Basic → App secret.");
    const v = await verifyWhatsAppCredentials({ accessToken, phoneNumberId });
    if (!v.ok) return jsonError(v.error);
    const current = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { whatsappVerifyToken: true } });
    data.waAccessToken = await encryptSecret(accessToken); // vault: encrypted at rest
    data.waPhoneNumberId = v.phoneNumberId;
    if (wabaId) data.waBusinessAccountId = wabaId;
    data.waAppSecret = await encryptSecret(appSecret);
    if (v.displayPhone) data.whatsappNumber = v.displayPhone;
    data.whatsappStatus = "connected";
    data.whatsappEnabled = true;
    data.whatsappVerifyToken = current?.whatsappVerifyToken
      ? await reEncryptSecret(current.whatsappVerifyToken) // legacy plaintext gets upgraded on touch
      : await encryptSecret(`sf-${randomUUID().replace(/-/g, "")}`);
    // Save first, then self-heal: extend a short-lived token + subscribe the
    // app to the WABA so webhooks actually fire. The report drives the green
    // check / red cross feedback in the connection dialog.
    await db.shop.update({ where: { id: ctx.shop.id }, data });
    const lifecycle = await ensureWhatsAppLifecycle(ctx.shop.id).catch(() => null);
    const saved = await db.shop.findUnique({ where: { id: ctx.shop.id }, include: { products: { orderBy: { sortOrder: "asc" } } } });
    if (!saved) return jsonError("Shop vanished while saving — try again.", 500);
    const { telegramBotToken: _tt, telegramWebhookSecret: _ts, waAccessToken: _at2, waAppSecret: _as2, whatsappVerifyToken: _vt2, ...safe } = saved;
    return Response.json({
      shop: { ...safe, telegramTokenSet: Boolean(_tt), whatsappTokenSet: Boolean(_at2), waAppSecretSet: Boolean(_as2), verifyTokenSet: Boolean(_vt2) },
      lifecycle,
    });
  }

  if (body.action === "add_whatsapp_app_secret") {
    // For shops already connected (token + phone id verified) that are missing
    // the App Secret — without it Meta's signed webhooks are dropped and the
    // agent can never hear the customer. No need to re-enter the token.
    const current = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { whatsappStatus: true, waAccessToken: true } });
    if (!current?.waAccessToken) return jsonError("Connect WhatsApp first — the App Secret completes an existing connection.", 409);
    const appSecret = String(body.appSecret ?? "").trim();
    if (!appSecret) return jsonError("Paste the App Secret from Meta App Settings → Basic.");
    if (!/^[0-9a-f]{16,64}$/i.test(appSecret)) {
      return jsonError("That doesn't look like a Meta App Secret — it's a 32-character hex string under App Settings → Basic.");
    }
    data.waAppSecret = await encryptSecret(appSecret);
    await db.shop.update({ where: { id: ctx.shop.id }, data });
    const lifecycle = await ensureWhatsAppLifecycle(ctx.shop.id).catch(() => null);
    return Response.json({ ok: true, lifecycle });
  }

  if (body.action === "disconnect_whatsapp") {
    data.whatsappStatus = "disconnected";
    data.waAccessToken = null;
    data.waPhoneNumberId = null;
    data.waAppSecret = null;
    data.waAppId = null;
    data.waTokenExpiresAt = null;
    data.waSubscribedAt = null;
    data.waLifecycleNote = null;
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
