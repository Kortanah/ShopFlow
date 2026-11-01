import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import type { Shop } from "@prisma/client";
import { getShopForUser, requireUser, jsonError } from "@/lib/auth";
import { slugifySubdomain, validateSubdomain } from "@/lib/channels";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

const DEFAULT_NODES = [
  { id: "trigger-whatsapp", type: "trigger", position: { x: -80, y: 220 }, data: { label: "WhatsApp message" } },
  { id: "agent", type: "agent", position: { x: 260, y: 200 }, data: { label: "AI Agent" } },
  { id: "reply", type: "reply", position: { x: 620, y: 220 }, data: { label: "Reply on WhatsApp" } },
  { id: "biz-info", type: "knowledge", position: { x: 240, y: 20 }, data: { label: "Business Info", source: "agent_profile" } },
  { id: "catalog", type: "knowledge", position: { x: 560, y: 20 }, data: { label: "Product Catalog", source: "products" } },
  { id: "handoff", type: "handoff", position: { x: 620, y: 420 }, data: { label: "Hand off to owner" } },
  { id: "order", type: "order", position: { x: 940, y: 320 }, data: { label: "Create order" } },
];
const DEFAULT_EDGES = [
  { id: "e1", source: "trigger-whatsapp", target: "agent" },
  { id: "e2", source: "agent", target: "reply" },
  { id: "e3", source: "biz-info", target: "agent" },
  { id: "e4", source: "catalog", target: "agent" },
  { id: "e5", source: "agent", target: "handoff", label: "if stuck" },
  { id: "e6", source: "agent", target: "order", label: "on purchase" },
];

export async function POST(req: Request) {
  const ctx = await requireUser();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");

  let shop: Shop | null = await getShopForUser(ctx.id);

  // Step 1 — business info (creates the shop + defaults)
  if (body.step === 1) {
    const name = String(body.business?.name ?? "").trim();
    if (name.length < 2) return jsonError("Shop name is required.");

    // The subdomain IS the shop's web address (slug.shopflow.app).
    // It must be available — if taken, the owner has to pick another name.
    let slug: string | null = null;
    const requested = slugifySubdomain(String(body.subdomain ?? ""));
    const validationError = validateSubdomain(requested);
    if (validationError) return jsonError(validationError, 409);
    if (!shop) {
      const clash = await db.shop.findUnique({ where: { slug: requested } });
      if (clash) return jsonError(`"${requested}" is already taken — choose another name.`, 409);
      slug = requested;
    } else if (requested !== shop.slug) {
      const clash = await db.shop.findUnique({ where: { slug: requested } });
      if (clash) return jsonError(`"${requested}" is already taken — choose another name.`, 409);
      slug = requested;
    }

    const shopData = {
      name,
      tagline: body.business?.tagline ? String(body.business.tagline) : null,
      about: body.business?.about ? String(body.business.about) : null,
      address: body.business?.address ? String(body.business.address) : null,
      hours: body.business?.hours ? String(body.business.hours) : null,
    };

    if (!shop) {
      shop = await db.shop.create({
        data: {
          ...shopData,
          slug: slug!,
          onboardingStep: 1,
          members: { create: { userId: ctx.id, role: "owner" } },
          agentProfile: {
            create: {
              greeting: `Hi! Welcome to ${name} 👋 How can I help you today?`,
              businessFacts: [body.business?.address && `Address: ${body.business.address}`, body.business?.hours && `Opening hours: ${body.business.hours}`]
                .filter(Boolean)
                .join("\n"),
            },
          },
          flows: { create: { name: "Main flow", active: true, nodes: JSON.stringify(DEFAULT_NODES), edges: JSON.stringify(DEFAULT_EDGES) } },
        },
        include: { agentProfile: true },
      });
    } else {
      shop = await db.shop.update({
        where: { id: shop.id },
        data: {
          ...shopData,
          ...(slug ? { slug } : {}),
          tagline: shopData.tagline ?? shop.tagline,
          about: shopData.about ?? shop.about,
          address: shopData.address ?? shop.address,
          hours: shopData.hours ?? shop.hours,
          onboardingStep: Math.max(shop.onboardingStep, 1),
        },
      });
    }
  }

  // Step 2 — first products
  if (body.step === 2) {
    if (!shop) return jsonError("Complete step 1 first.");
    const products = Array.isArray(body.products) ? body.products : [];
    let i = 0;
    for (const p of products) {
      const pname = String(p?.name ?? "").trim();
      if (!pname) continue;
      const price = Math.max(0, Number(p?.price ?? 0) || 0);
      await db.product.create({
        data: {
          shopId: shop.id,
          name: pname,
          price,
          description: p?.description ? String(p.description) : null,
          category: p?.category ? String(p.category) : null,
          stock: Math.max(0, Number(p?.stock ?? 20) || 0),
          sortOrder: i++,
        },
      });
    }
    shop = await db.shop.update({ where: { id: shop.id }, data: { onboardingStep: Math.max(shop.onboardingStep, 2) } });
  }

  // Step 3 — connect channels (WhatsApp now; Telegram optional)
  if (body.step === 3) {
    if (!shop) return jsonError("Complete step 1 first.");
    const number = String(body.whatsappNumber ?? "").trim();
    if (number.length < 6) return jsonError("Enter the WhatsApp Business number to connect.");
    const tgData: Record<string, unknown> = {};
    if (body.telegramBotToken && body.telegramBotUsername) {
      const token = String(body.telegramBotToken).trim();
      const username = String(body.telegramBotUsername).trim().replace(/^@/, "");
      if (!token.includes(":")) return jsonError("The Telegram bot token should look like 123456789:AAH… (from @BotFather).");
      if (!/^[a-zA-Z0-9_]{4,32}$/.test(username)) return jsonError("Enter the bot username without @.");
      tgData.telegramBotToken = token;
      tgData.telegramBotUsername = username;
      tgData.telegramWebhookSecret = `sf-${randomUUID().replace(/-/g, "")}`;
      tgData.telegramStatus = "connected";
    }
    shop = await db.shop.update({
      where: { id: shop.id },
      data: { whatsappNumber: number, whatsappStatus: "connected", onboardingStep: 3, onboardingDone: true, ...tgData },
    });
  }

  if (!shop) return jsonError("Nothing to do — complete a step first.");
  return Response.json({ ok: true, shop: { id: shop.id, slug: shop.slug, onboardingStep: shop.onboardingStep } });
}
