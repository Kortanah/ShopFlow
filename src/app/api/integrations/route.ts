import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { sendWhatsAppText } from "@/lib/whatsapp";
import { ensureWhatsAppLifecycle } from "@/lib/whatsapp-lifecycle";
import { telegramConnectionCheck, sendTelegramMessage } from "@/lib/telegram";
import { publicOrigin } from "@/lib/origin";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const shop = await db.shop.findUnique({ where: { id: ctx.shop.id }, include: { sheets: { include: { _count: { select: { rows: true } } } } } });
  if (!shop) return jsonError("Shop not found.", 404);

  // the owner-facing verify token for Meta's webhook handshake (generated once,
  // stored encrypted — decrypted here only for the owner's own webhook setup)
  let verifyToken = await decryptSecret(shop.whatsappVerifyToken);
  if (!verifyToken) {
    verifyToken = `sf-${randomUUID().replace(/-/g, "")}`;
    await db.shop.update({ where: { id: shop.id }, data: { whatsappVerifyToken: await encryptSecret(verifyToken) } }).catch(() => {});
  }

  const origin = publicOrigin(req);
  const events = await db.channelEvent.findMany({
    where: { shopId: ctx.shop.id },
    orderBy: { receivedAt: "desc" },
    take: 8,
  });
  const outbound = await db.outboundMessage.findMany({
    where: { shopId: ctx.shop.id },
    orderBy: { createdAt: "desc" },
    take: 8,
  });

  const waReal = Boolean(shop.waAccessToken && shop.waPhoneNumberId);
  const note =
    shop.whatsappStatus === "connected" && waReal
      ? "Live on the Meta WhatsApp Cloud API — customer messages arrive via Meta's webhook and your agent replies through Meta."
      : shop.whatsappStatus === "pending"
        ? "Number saved, but the connection is not finished — your agent can't receive or answer customers yet. Complete the connection below."
        : "Not connected — press Connect and follow the guided Meta Cloud API setup.";

  const tokenExpires = shop.waTokenExpiresAt ? new Date(shop.waTokenExpiresAt) : null;
  const tokenDaysLeft = tokenExpires ? Math.max(0, Math.ceil((tokenExpires.getTime() - Date.now()) / 86_400_000)) : null;

  return Response.json({
    whatsapp: {
      status: shop.whatsappStatus,
      number: shop.whatsappNumber,
      enabled: shop.whatsappEnabled,
      real: waReal,
      webhookUrl: origin ? `${origin}/api/public/whatsapp/webhook` : null,
      webhookReady: Boolean(origin),
      verifyToken,
      appId: shop.waAppId,
      tokenExpiresAt: shop.waTokenExpiresAt,
      tokenDaysLeft,
      subscribedAt: shop.waSubscribedAt,
      lifecycleNote: shop.waLifecycleNote,
      credentials: {
        tokenSet: Boolean(shop.waAccessToken),
        phoneIdSet: Boolean(shop.waPhoneNumberId),
        appSecretSet: Boolean(shop.waAppSecret),
        verifyTokenSet: Boolean(shop.whatsappVerifyToken),
      },
      note,
    },
    telegram: {
      status: shop.telegramStatus,
      botUsername: shop.telegramBotUsername,
      tokenSet: Boolean(shop.telegramBotToken),
      enabled: shop.telegramEnabled,
      webhookUrl: origin ? `${origin}/api/public/telegram/webhook` : null,
      webhookReady: Boolean(origin),
      note:
        shop.telegramStatus === "connected"
          ? `Bot connected and verified with Telegram (@${shop.telegramBotUsername}). Real customer chats are answered in place; the test below runs the same agent pipeline.`
          : "Create a bot with @BotFather, paste its token below and your agent answers customers on Telegram for real.",
    },
    sheets: (shop?.sheets ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      rows: s._count.rows,
      status: "connected",
      note: "Server-side connector: the agent reads and appends rows through this workbook.",
    })),
    recentEvents: events.map((e) => ({ id: e.id, channel: e.channel, providerMessageId: e.providerMessageId, status: e.status, error: e.error, receivedAt: e.receivedAt })),
    recentOutbound: outbound.map((o) => ({ id: o.id, provider: o.provider, state: o.state, error: o.error, body: o.body.slice(0, 80), createdAt: o.createdAt })),
  });
}

export async function POST(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);

  // ── REAL outbound test: send an actual WhatsApp message via the Cloud API ──
  if (body?.action === "wa_test_send") {
    const shop = await db.shop.findUnique({ where: { id: ctx.shop.id } });
    const token = await decryptSecret(shop?.waAccessToken ?? null);
    if (!token || !shop?.waPhoneNumberId) {
      return jsonError("Finish the WhatsApp connection first — the test sends a real message through your Meta credentials.", 409);
    }
    const to = String(body.to ?? "").trim();
    if (to.replace(/[^0-9]/g, "").length < 8) return jsonError("Enter the destination number in international format, e.g. +233 24 123 4567.");
    const sent = await sendWhatsAppText({
      accessToken: token,
      phoneNumberId: shop.waPhoneNumberId,
      to,
      text: String(body.text ?? "Hi from your ShopFlow agent — this is a real delivery test. Reply to this message and the agent will answer it."),
    });
    return Response.json(sent, { status: sent.ok ? 200 : 502 });
  }

  // ── REAL Telegram check: getMe + getWebhookInfo + real chat discovery ──────
  if (body?.action === "tg_check") {
    const shop = await db.shop.findUnique({ where: { id: ctx.shop.id } });
    const token = await decryptSecret(shop?.telegramBotToken ?? null);
    if (!token) return jsonError("Connect your Telegram bot first — the check talks to the real Telegram API.", 409);
    const check = await telegramConnectionCheck(token);
    return Response.json(check, { status: check.ok ? 200 : 502 });
  }

  // ── REAL Telegram send: message an existing chat that wrote to the bot ─────
  if (body?.action === "tg_test_send") {
    const shop = await db.shop.findUnique({ where: { id: ctx.shop.id } });
    const token = await decryptSecret(shop?.telegramBotToken ?? null);
    if (!token) return jsonError("Connect your Telegram bot first.", 409);
    const chatId = String(body.chatId ?? "").trim();
    if (!chatId) return jsonError("Choose a chat that has already messaged your bot (or send your bot any message first, then re-run the check).");
    const sent = await sendTelegramMessage({ botToken: token, chatId, text: String(body.text ?? "Hi! This is a real delivery test from your ShopFlow agent.") });
    return Response.json(sent, { status: sent.ok ? 200 : 502 });
  }

  // ── Connection health check & self-repair: extend short-lived tokens, ──────
  // subscribe the app to the WABA, report every step honestly.
  if (body?.action === "wa_lifecycle") {
    const report = await ensureWhatsAppLifecycle(ctx.shop.id).catch((err) => ({
      ok: false as const,
      longLived: false,
      steps: [{ key: "error", ok: false, message: err instanceof Error ? err.message : "The check could not run." }],
    }));
    return Response.json(report, { status: report.ok ? 200 : 502 });
  }

  return jsonError("Unknown action.");
}
