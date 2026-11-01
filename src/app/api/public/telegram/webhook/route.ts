import { db } from "@/lib/db";
import { processInbound } from "@/lib/whatsapp";
import { extractTelegramMessage, findShopForTelegramSecret } from "@/lib/telegram";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Telegram bot webhook receiver.
 * Telegram is configured via setWebhook with a secret_token; every update then
 * carries `X-Telegram-Bot-Api-Secret-Token`, which we use to resolve the shop.
 * Durable + idempotent: the raw update is stored before processing, keyed by
 * `tg.<message_id>.<chat_id>` so retries never double-answer.
 */
export async function POST(req: Request) {
  const raw = await req.text();

  const shop = await findShopForTelegramSecret(req.headers.get("x-telegram-bot-api-secret-token"));
  if (!shop) return new Response("Forbidden", { status: 403 });

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("Bad payload", { status: 400 });
  }

  const inbound = extractTelegramMessage(payload);
  if (!inbound) return Response.json({ ok: true, ignored: true });

  try {
    const result = await processInbound({
      shopId: shop.id,
      customerPhone: inbound.phone,
      customerName: inbound.name,
      text: inbound.text,
      providerMessageId: inbound.providerMessageId,
      rawPayload: raw,
      viaWebhook: true,
      channel: "telegram",
    });
    return Response.json({ ok: true, result });
  } catch (err) {
    console.error("[telegram webhook] processing failed", err);
    // Event stays 'received' in the durable inbox so retries can recover it.
    return Response.json({ ok: true, retriable: true }, { status: 200 });
  }
}

/** Telegram does not use a verification handshake; return harmless info. */
export async function GET() {
  return Response.json({
    ok: true,
    note: "Telegram webhook receiver. Set your bot's webhook to this URL with a secret_token via setWebhook.",
  });
}
