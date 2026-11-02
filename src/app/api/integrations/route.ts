import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { simulateInbound, simulateTelegramInbound } from "@/lib/whatsapp";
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
  return Response.json({
    whatsapp: {
      status: shop.whatsappStatus,
      number: shop.whatsappNumber,
      enabled: shop.whatsappEnabled,
      real: Boolean(shop.waAccessToken && shop.waPhoneNumberId),
      webhookUrl: origin ? `${origin}/api/public/whatsapp/webhook` : "/api/public/whatsapp/webhook",
      webhookReady: Boolean(origin),
      verifyToken,
      note: shop.waAccessToken
        ? "Connected through the Meta WhatsApp Cloud API — real customer messages arrive via Meta's webhook and replies are delivered by Meta."
        : shop.whatsappStatus === "connected"
          ? "Sandbox connection: inbound/outbound run through the built-in simulator. Use Connect to guide you through the real Meta Cloud API setup."
          : "Not connected yet — press Connect and follow the guided setup for the Meta WhatsApp Cloud API.",
    },
    telegram: {
      status: shop.telegramStatus,
      botUsername: shop.telegramBotUsername,
      tokenSet: Boolean(shop.telegramBotToken),
      enabled: shop.telegramEnabled,
      webhookUrl: origin ? `${origin}/api/public/telegram/webhook` : "/api/public/telegram/webhook",
      webhookReady: Boolean(origin),
      note:
        shop.telegramStatus === "connected"
          ? `Bot connected and verified with Telegram (@${shop.telegramBotUsername}). Real customer chats are answered in-place; the sandbox test below runs the same pipeline.`
          : "Create a bot with @BotFather, paste its token below and your agent answers customers on Telegram for real.",
    },
    sheets: (shop?.sheets ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      rows: s._count.rows,
      status: "connected",
      note: "Sandbox connector: server functions read/append this workbook exactly like the Google Sheets API integration would.",
    })),
    recentEvents: events.map((e) => ({ id: e.id, channel: e.channel, providerMessageId: e.providerMessageId, status: e.status, receivedAt: e.receivedAt })),
    recentOutbound: outbound.map((o) => ({ id: o.id, state: o.state, body: o.body.slice(0, 80), createdAt: o.createdAt })),
  });
}

export async function POST(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);

  if (body?.action === "send_test_message") {
    const channel = body.channel === "telegram" ? "telegram" : "whatsapp";
    const result =
      channel === "telegram"
        ? await simulateTelegramInbound(ctx.shop.id, "guest", "Test Customer", String(body.text ?? "Hi! Is the sourdough still available?"))
        : await simulateInbound(ctx.shop.id, "+1 555 0000", "Test Customer", String(body.text ?? "Hi! Is the sourdough still available?"));
    return Response.json({ ok: true, result });
  }
  return jsonError("Unknown action.");
}
