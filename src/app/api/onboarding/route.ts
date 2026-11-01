import { db } from "@/lib/db";
import { getShopForUser, requireUser, jsonError } from "@/lib/auth";

function slugify(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "my-shop";
}

async function uniqueSlug(base: string) {
  let slug = base;
  let i = 1;
  while (await db.shop.findUnique({ where: { slug } })) {
    i += 1;
    slug = `${base}-${i}`;
  }
  return slug;
}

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

  let shop = await getShopForUser(ctx.id);

  // Step 1 — business info (creates the shop + defaults)
  if (body.step === 1) {
    const name = String(body.business?.name ?? "").trim();
    if (name.length < 2) return jsonError("Shop name is required.");
    if (!shop) {
      shop = await db.shop.create({
        data: {
          name,
          slug: await uniqueSlug(slugify(name)),
          tagline: body.business?.tagline ? String(body.business.tagline) : null,
          about: body.business?.about ? String(body.business.about) : null,
          address: body.business?.address ? String(body.business.address) : null,
          hours: body.business?.hours ? String(body.business.hours) : null,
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
          name,
          tagline: body.business?.tagline ? String(body.business.tagline) : shop.tagline,
          about: body.business?.about ? String(body.business.about) : shop.about,
          address: body.business?.address ? String(body.business.address) : shop.address,
          hours: body.business?.hours ? String(body.business.hours) : shop.hours,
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

  // Step 3 — connect WhatsApp (simulated connection in this sandbox)
  if (body.step === 3) {
    if (!shop) return jsonError("Complete step 1 first.");
    const number = String(body.whatsappNumber ?? "").trim();
    if (number.length < 6) return jsonError("Enter the WhatsApp Business number to connect.");
    shop = await db.shop.update({
      where: { id: shop.id },
      data: { whatsappNumber: number, whatsappStatus: "connected", onboardingStep: 3, onboardingDone: true },
    });
  }

  return Response.json({ ok: true, shop: { id: shop.id, slug: shop.slug, onboardingStep: shop.onboardingStep } });
}
