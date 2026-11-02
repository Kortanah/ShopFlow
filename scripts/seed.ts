/**
 * ShopFlow demo seed — creates a demo owner with a fully populated shop:
 * products, agent profile, flow graph, stock sheet, conversations, orders.
 * Idempotent: wipes demo data first.
 */
import { PrismaClient } from "@prisma/client";
import { createHash } from "crypto";
import { encryptSecret } from "../src/lib/crypto";

const prisma = new PrismaClient();

function hashPassword(pw: string) {
  return createHash("sha256").update(`shopflow::${pw}`).digest("hex");
}

const FLOW_NODES = [
  { id: "trigger-whatsapp", type: "trigger", position: { x: -80, y: 220 }, data: { label: "WhatsApp message", channel: "whatsapp" } },
  { id: "agent", type: "agent", position: { x: 260, y: 200 }, data: { label: "AI Agent", model: "glm-4.6" } },
  { id: "reply", type: "reply", position: { x: 620, y: 220 }, data: { label: "Reply on WhatsApp" } },
  { id: "biz-info", type: "knowledge", position: { x: 240, y: 20 }, data: { label: "Business Info", source: "agent_profile" } },
  { id: "catalog", type: "knowledge", position: { x: 560, y: 20 }, data: { label: "Product Catalog", source: "products" } },
  { id: "sheet-read", type: "sheet_read", position: { x: 880, y: 20 }, data: { label: "Google Sheet: read", sheetName: "Stock levels", mode: "context" } },
  { id: "sheet-add", type: "sheet_append", position: { x: 940, y: 420 }, data: { label: "Google Sheet: add row", sheetName: "Stock levels" } },
  { id: "handoff", type: "handoff", position: { x: 620, y: 420 }, data: { label: "Hand off to owner" } },
  { id: "order", type: "order", position: { x: 940, y: 300 }, data: { label: "Create order" } },
];

const FLOW_EDGES = [
  { id: "e1", source: "trigger-whatsapp", target: "agent" },
  { id: "e2", source: "agent", target: "reply" },
  { id: "e3", source: "biz-info", target: "agent" },
  { id: "e4", source: "catalog", target: "agent" },
  { id: "e5", source: "sheet-read", target: "agent" },
  { id: "e6", source: "agent", target: "handoff", label: "if stuck" },
  { id: "e7", source: "agent", target: "order", label: "on purchase" },
  { id: "e8", source: "order", target: "sheet-add", label: "append row" },
];

async function main() {
  // wipe previous demo content (shop first — it cascades to all its children)
  await prisma.shop.deleteMany({ where: { slug: "marigold-market" } });
  await prisma.user.deleteMany({ where: { email: { in: ["owner@shopflow.demo", "admin@shopflow.dev"] } } });

  // Platform admin (developer) — manages users, shops and the AI model config at /admin
  await prisma.user.create({
    data: {
      email: "admin@shopflow.dev",
      name: "ShopFlow Developer",
      passwordHash: hashPassword("Admin#2026-Flow"),
      provider: "email",
      role: "admin",
    },
  });

  const user = await prisma.user.create({
    data: {
      email: "owner@shopflow.demo",
      name: "Amina · Marigold Market",
      passwordHash: hashPassword("demo1234"),
      provider: "email",
    },
  });

  const shop = await prisma.shop.create({
    data: {
      name: "Marigold Market",
      slug: "marigold-market",
      tagline: "Neighborhood goods, baked & brewed daily",
      about: "A family-run corner market in the old town. Fresh sourdough every morning, small-batch skincare from the herbalist next door, and a curated rack of local sneakers.",
      address: "12 Marigold Lane, Old Town",
      hours: "Mon–Sat 8:00–19:00, Sun 9:00–14:00",
      whatsappNumber: "+1 555 0142",
      whatsappStatus: "connected",
      telegramBotUsername: "MarigoldHelpBot",
      telegramBotToken: null, // sandbox: simulated delivery until a real BotFather token is set
      telegramWebhookSecret: await encryptSecret("sf-demo-secret-marigold"), // vault: encrypted at rest
      telegramStatus: "connected",
      published: true,
      onboardingStep: 3,
      onboardingDone: true,
      members: { create: { userId: user.id, role: "owner" } },
      products: {
        create: [
          { name: "Country Sourdough Loaf", description: "48h fermented, stone-baked every morning. Crust that sings.", price: 6.5, imageUrl: "/demo/bread.jpg", category: "Bakery", stock: 24, sortOrder: 0 },
          { name: "Trail Runner LX Sneakers", description: "Local brand. Recycled knit upper, marathon-tested sole.", price: 89.0, imageUrl: "/demo/sneakers.jpg", category: "Footwear", stock: 8, sortOrder: 1 },
          { name: "Calendula Face Balm", description: "Herbalist-made with market calendula. 30ml glass jar.", price: 14.0, imageUrl: "/demo/skincare.jpg", category: "Skincare", stock: 15, sortOrder: 2 },
          { name: "Wildflower Honey 500g", description: "Raw honey from rooftop hives four streets away.", price: 11.0, category: "Pantry", stock: 30, sortOrder: 3 },
          { name: "Market Tote (canvas)", description: "Heavy canvas tote, marigold print, carries a week of groceries.", price: 9.0, category: "Goods", stock: 40, sortOrder: 4 },
        ],
      },
      agentProfile: {
        create: {
          enabled: true,
          tone: "warm",
          greeting: "Hi! Welcome to Marigold Market 🌼 I can help with our menu, stock, or placing an order. What are you looking for?",
          businessFacts:
            "We are a family-run corner market in Old Town, open Mon–Sat 8:00–19:00 and Sun 9:00–14:00.\nWe bake sourdough fresh every morning and usually sell out by noon.\nLocal delivery is free within 3 km for orders over $20; otherwise $2 flat.\nWe hold online orders for 24 hours at the counter.\nWe accept cash, card and bank transfer at pickup. No online payments yet.",
          faq: JSON.stringify([
            { q: "Do you deliver?", a: "Yes — free within 3 km over $20, otherwise $2 flat. Same-day if you order before 15:00." },
            { q: "Is the bread vegan?", a: "Our country sourdough is just flour, water, salt and starter — fully vegan." },
            { q: "Can I reserve a loaf?", a: "Absolutely. Tell me which product and quantity and I'll set it aside for counter pickup within 24h." },
          ]),
          handoffRules:
            "Hand off to the owner when: the customer asks for a human; the customer is upset or complains; a question cannot be answered from the business info or catalog; an order is above $150; a refund is requested.",
          modelName: "glm-4.6",
        },
      },
      flows: {
        create: {
          name: "Main flow",
          active: true,
          nodes: JSON.stringify(FLOW_NODES),
          edges: JSON.stringify(FLOW_EDGES),
        },
      },
      sheets: {
        create: {
          name: "Stock levels",
          columns: JSON.stringify(["SKU", "Product", "Stock", "Price"]),
          rows: {
            create: [
              { rowIndex: 0, cells: JSON.stringify(["MM-BRD-01", "Country Sourdough Loaf", "24", "6.50"]) },
              { rowIndex: 1, cells: JSON.stringify(["MM-SNK-LX", "Trail Runner LX Sneakers", "8", "89.00"]) },
              { rowIndex: 2, cells: JSON.stringify(["MM-SKN-CB", "Calendula Face Balm", "15", "14.00"]) },
              { rowIndex: 3, cells: JSON.stringify(["MM-HNY-05", "Wildflower Honey 500g", "30", "11.00"]) },
              { rowIndex: 4, cells: JSON.stringify(["MM-TOT-01", "Market Tote (canvas)", "40", "9.00"]) },
            ],
          },
        },
      },
    },
  });

  // ── Conversations ──
  const now = Date.now();
  const ago = (m: number) => new Date(now - m * 60_000);

  const conv1 = await prisma.conversation.create({
    data: {
      shopId: shop.id,
      customerName: "Devon M.",
      customerPhone: "+1 555 2231",
      channel: "whatsapp",
      status: "agent",
      lastMessageAt: ago(12),
      messages: {
        create: [
          { role: "customer", content: "Hi! Do you still have sourdough today?", createdAt: ago(25) },
          { role: "agent", content: "Hi Devon! 🌼 Yes — we baked 24 loaves this morning and 6 are left. Want me to hold one for you?", createdAt: ago(24), meta: JSON.stringify({ trace: { knowledge: ["catalog", "sheet_read"], tools: [], model: "glm-4.6" } }) },
          { role: "customer", content: "Yes please, and one honey jar. Can I pick up after 5?", createdAt: ago(20) },
          { role: "agent", content: "Done! 🍞 1× Country Sourdough Loaf ($6.50) and 1× Wildflower Honey 500g ($11.00) — total $17.50, held under Devon for pickup after 5. We're open until 19:00. Anything else?", createdAt: ago(19), meta: JSON.stringify({ trace: { knowledge: ["catalog"], tools: [{ name: "create_order", args: { items: ["Sourdough", "Honey"] }, result: "order created" }], model: "glm-4.6" } }) },
          { role: "customer", content: "Perfect, thanks!", createdAt: ago(12) },
        ],
      },
      orders: {
        create: {
          shopId: shop.id,
          customerName: "Devon M.",
          customerPhone: "+1 555 2231",
          items: JSON.stringify([
            { productId: "sourdough", name: "Country Sourdough Loaf", qty: 1, price: 6.5 },
            { productId: "honey", name: "Wildflower Honey 500g", qty: 1, price: 11.0 },
          ]),
          total: 17.5,
          status: "confirmed",
          source: "chat",
        },
      },
    },
  });

  await prisma.conversation.create({
    data: {
      shopId: shop.id,
      customerName: "Priya R.",
      customerPhone: "+1 555 8890",
      channel: "whatsapp",
      status: "needs_owner",
      handoffReason: "Customer is upset — delivery arrived late, asked for a refund (rule: refunds → owner).",
      unreadForOwner: 2,
      lastMessageAt: ago(6),
      messages: {
        create: [
          { role: "customer", content: "My delivery was 2 hours late and the bread was cold.", createdAt: ago(30) },
          { role: "agent", content: "I'm really sorry about that, Priya. That's not the experience we want. Let me get the owner for you right away.", createdAt: ago(29), meta: JSON.stringify({ trace: { knowledge: [], tools: [{ name: "hand_off_to_owner", args: { reason: "complaint/refund" }, result: "flagged needs_owner" }], handoff: true, model: "glm-4.6" } }) },
          { role: "customer", content: "I'd like a refund for the loaf honestly.", createdAt: ago(6) },
        ],
      },
    },
  });

  await prisma.conversation.create({
    data: {
      shopId: shop.id,
      customerName: "Tomas K.",
      customerPhone: "+1 555 4471",
      channel: "whatsapp",
      status: "owner",
      lastMessageAt: ago(48),
      messages: {
        create: [
          { role: "customer", content: "Do you make wedding cakes? Need one for 60 people in 3 weeks.", createdAt: ago(60) },
          { role: "agent", content: "That's a special request! Let me get the owner for you to sort the details.", createdAt: ago(59), meta: JSON.stringify({ trace: { knowledge: [], tools: [{ name: "hand_off_to_owner", args: { reason: "custom order not in info" }, result: "flagged needs_owner" }], handoff: true, model: "glm-4.6" } }) },
          { role: "customer", content: "Sure, sounds good.", createdAt: ago(55) },
          { role: "owner", content: "Hi Tomas, Amina here 👋 We do celebration cakes up to 80 guests. Can you share a date and a rough design?", createdAt: ago(48) },
        ],
      },
    },
  });

  // Test-chat conversation (owner sandbox, not shown in main inbox filter)
  await prisma.conversation.create({
    data: {
      shopId: shop.id,
      customerName: "Test chat",
      customerPhone: "test-local",
      channel: "test",
      status: "agent",
      lastMessageAt: ago(300),
      messages: {
        create: [
          { role: "system", content: "Test chat started — messages here never reach real customers.", createdAt: ago(300) },
        ],
      },
    },
  });

  // Telegram-channel conversation so the multi-channel inbox has a demo
  await prisma.conversation.create({
    data: {
      shopId: shop.id,
      customerName: "Kwame A.",
      customerPhone: "tg:@kwame_a",
      channel: "telegram",
      status: "agent",
      lastMessageAt: ago(34),
      messages: {
        create: [
          { role: "customer", content: "Hey! Found you through Telegram — is the Calendula balm in stock?", createdAt: ago(40) },
          { role: "agent", content: "Hi Kwame! 🌼 Yes — the Calendula Face Balm is in stock ($14, 30ml glass jar). Want me to hold one for counter pickup or arrange delivery?", createdAt: ago(34), meta: JSON.stringify({ trace: { knowledge: ["catalog"], tools: [], model: "glm-4.6", channel: "telegram" } }) },
        ],
      },
    },
  });

  // Older orders for the board
  await prisma.order.createMany({
    data: [
      {
        shopId: shop.id,
        customerName: "Lena F.",
        customerPhone: "+1 555 3320",
        items: JSON.stringify([{ productId: "skincare", name: "Calendula Face Balm", qty: 2, price: 14.0 }]),
        total: 28.0,
        status: "fulfilled",
        source: "chat",
        createdAt: ago(1400),
      },
      {
        shopId: shop.id,
        customerName: "Marcus W.",
        customerPhone: "+1 555 7714",
        items: JSON.stringify([{ productId: "sneakers", name: "Trail Runner LX Sneakers", qty: 1, price: 89.0 }]),
        total: 89.0,
        status: "new",
        source: "site",
        createdAt: ago(90),
      },
    ],
  });

  console.log("Seed complete:", { userId: user.id, shopId: shop.id, conv1: conv1.id });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
