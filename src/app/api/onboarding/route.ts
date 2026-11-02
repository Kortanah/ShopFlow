import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import type { Shop } from "@prisma/client";
import { getShopForUser, requireUser, jsonError } from "@/lib/auth";
import { slugifySubdomain, validateSubdomain } from "@/lib/channels";
import { isKnownCountry, isKnownCurrency } from "@/lib/locale";
import { verifyTelegramToken } from "@/lib/telegram";
import { encryptSecret } from "@/lib/crypto";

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

    // The subdomain IS the shop's web address (slug.shopflow.app). It is picked
    // ONCE, at shop creation, and is then locked for the owner — only a platform
    // admin can rename a shop's subdomain later. Any requested change for an
    // existing shop is ignored here.
    let slug: string | null = null;
    if (!shop) {
      const requested = slugifySubdomain(String(body.subdomain ?? ""));
      const validationError = validateSubdomain(requested);
      if (validationError) return jsonError(validationError, 409);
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

    // Business country (ISO alpha-2) + payout currency (ISO 4217) — both
    // validated against the shared locale tables so the DB never holds garbage.
    let country: string | null = null;
    if (body.country) {
      const iso = String(body.country).trim().toUpperCase();
      if (!isKnownCountry(iso)) return jsonError("That country isn't in our list — pick one from the dropdown.");
      country = iso;
    }
    let currency: string | null = null;
    if (body.currency) {
      const code = String(body.currency).trim().toUpperCase();
      if (!isKnownCurrency(code)) return jsonError("That currency isn't in our list — pick one from the dropdown.");
      currency = code;
    }

    if (!shop) {
      shop = await db.shop.create({
        data: {
          ...shopData,
          slug: slug!,
          ...(country ? { country } : {}),
          ...(currency ? { currency } : {}),
          onboardingStep: 1,
          whatsappEnabled: false, // channels turn on when they're actually connected (step 3 / Integrations)
          telegramEnabled: false,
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
          ...(country ? { country } : {}),
          ...(currency ? { currency } : {}),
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

  // Step 3 — connect channels (both optional; Telegram token is verified against the real API)
  if (body.step === 3) {
    if (!shop) return jsonError("Complete step 1 first.");
    const number = String(body.whatsappNumber ?? "").trim();
    const waData: Record<string, unknown> = {};
    if (number) {
      const digits = number.replace(/[^0-9]/g, "");
      if (digits.length < 8 || digits.length > 15) {
        return jsonError("The WhatsApp number should be in international format, e.g. +1 555 014 2266 (8–15 digits) — or leave it empty for now.");
      }
      waData.whatsappNumber = number;
      // Honest state: a bare number cannot receive agent replies. Real replies
      // require the Meta Cloud API credentials — finished in Integrations.
      waData.whatsappStatus = "pending";
      waData.whatsappEnabled = true;
    }
    const tgToken = body.telegramBotToken ? String(body.telegramBotToken).trim() : "";
    const tgUsername = body.telegramBotUsername ? String(body.telegramBotUsername).trim().replace(/^@/, "") : "";
    const tgData: Record<string, unknown> = {};
    if (tgToken || tgUsername) {
      if (!tgToken || !tgUsername) return jsonError("Telegram needs both the bot username and its token — fill in both, or leave both empty.");
      if (!/^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(tgToken)) return jsonError("The Telegram bot token should look like 123456789:AAH… (from @BotFather).");
      const v = await verifyTelegramToken(tgToken);
      if (!v.ok) return jsonError(`Telegram rejected this token — ${v.error}`);
      tgData.telegramBotToken = await encryptSecret(tgToken); // vault: encrypted at rest
      tgData.telegramBotUsername = v.bot.username; // authoritative — straight from Telegram
      tgData.telegramWebhookSecret = await encryptSecret(`sf-${randomUUID().replace(/-/g, "")}`);
      tgData.telegramStatus = "connected";
      tgData.telegramEnabled = true;
    }
    shop = await db.shop.update({
      where: { id: shop.id },
      data: { onboardingStep: 3, onboardingDone: true, ...waData, ...tgData },
    });
  }

  if (!shop) return jsonError("Nothing to do — complete a step first.");
  return Response.json({ ok: true, shop: { id: shop.id, slug: shop.slug, onboardingStep: shop.onboardingStep } });
}
