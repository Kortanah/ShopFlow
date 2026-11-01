import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { slugifySubdomain, validateSubdomain } from "@/lib/channels";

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
  const { telegramBotToken: _t, telegramWebhookSecret: _s, ...safeShop } = shop;
  return Response.json({ shop: { ...safeShop, telegramTokenSet: Boolean(_t) } });
}

export async function PATCH(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");

  const data: Record<string, unknown> = {};
  for (const key of ["name", "tagline", "about", "address", "hours", "accent", "currency"] as const) {
    if (body[key] !== undefined) data[key] = String(body[key]);
  }
  if (typeof body.published === "boolean") data.published = body.published;
  if (body.action === "connect_whatsapp") {
    if (!body.whatsappNumber || String(body.whatsappNumber).length < 6) return jsonError("Enter the WhatsApp Business number to connect.");
    data.whatsappNumber = String(body.whatsappNumber);
    data.whatsappStatus = "connected";
  }
  if (body.action === "disconnect_whatsapp") {
    data.whatsappStatus = "disconnected";
  }
  if (body.action === "connect_telegram") {
    const token = String(body.botToken ?? "").trim();
    const username = String(body.botUsername ?? "").trim().replace(/^@/, "");
    if (!token.includes(":")) return jsonError("Paste the bot token from @BotFather (looks like 123456789:AAH…).");
    if (!/^[a-zA-Z0-9_]{4,32}$/.test(username)) return jsonError("Enter your bot's username (without @).");
    data.telegramBotToken = token;
    data.telegramBotUsername = username;
    data.telegramWebhookSecret = `sf-${randomUUID().replace(/-/g, "")}`;
    data.telegramStatus = "connected";
  }
  if (body.action === "disconnect_telegram") {
    data.telegramStatus = "disconnected";
    data.telegramBotToken = null;
    data.telegramWebhookSecret = "";
  }
  if (body.action === "change_slug") {
    const slug = slugifySubdomain(String(body.slug ?? ""));
    const err = validateSubdomain(slug);
    if (err) return jsonError(err);
    if (slug !== ctx.shop.slug) {
      const clash = await db.shop.findUnique({ where: { slug } });
      if (clash) return jsonError(`"${slug}" is already taken — choose another name.`);
      data.slug = slug;
    }
  }

  const shop = await db.shop.update({ where: { id: ctx.shop.id }, data, include: { products: { orderBy: { sortOrder: "asc" } } } });
  const { telegramBotToken: _t, telegramWebhookSecret: _s, ...safeShop } = shop;
  return Response.json({ shop: { ...safeShop, telegramTokenSet: Boolean(_t) } });
}
