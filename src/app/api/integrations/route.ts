import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { simulateInbound, simulateTelegramInbound } from "@/lib/whatsapp";
import { telegramWebhookUrl } from "@/lib/telegram";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const shop = await db.shop.findUnique({ where: { id: ctx.shop.id }, include: { sheets: { include: { _count: { select: { rows: true } } } } } });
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
      status: shop?.whatsappStatus ?? "disconnected",
      number: shop?.whatsappNumber ?? null,
      webhookUrl: "/api/public/whatsapp/webhook",
      note:
        shop?.whatsappStatus === "connected"
          ? "Sandbox connection: inbound/outbound run through the built-in simulator with the same durable pipeline a Meta connection would use."
          : "Connect a WhatsApp Business number in onboarding or with the action below.",
    },
    telegram: {
      status: shop?.telegramStatus ?? "disconnected",
      botUsername: shop?.telegramBotUsername ?? null,
      tokenSet: Boolean(shop?.telegramBotToken),
      webhookUrl: telegramWebhookUrl(),
      note:
        shop?.telegramStatus === "connected"
          ? "Bot connected. Without a live BotFather token the sandbox simulator delivers inbound/outbound; with a real token, replies go straight to the customer's chat."
          : "Create a bot with @BotFather, paste its token below and customers can reach your agent on Telegram.",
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
