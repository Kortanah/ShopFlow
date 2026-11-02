import { PrismaClient } from "@prisma/client";
const p = new PrismaClient();

const ago = (d: Date) => `${Math.round((Date.now() - d.getTime()) / 60000)}min ago`;

const main = async () => {
  const shops = await p.shop.findMany({
    select: {
      id: true, name: true, slug: true, whatsappNumber: true, whatsappStatus: true,
      waPhoneNumberId: true, waAccessToken: true, waAppSecret: true, whatsappVerifyToken: true,
      telegramBotToken: true, telegramStatus: true, createdAt: true,
      _count: { select: { conversations: true, products: true, orders: true } },
    },
  });
  console.log("=== SHOPS ===");
  for (const s of shops) {
    console.log(JSON.stringify({
      name: s.name, slug: s.slug, waNumber: s.whatsappNumber, waStatus: s.whatsappStatus,
      hasPhoneId: !!s.waPhoneNumberId, hasToken: !!s.waAccessToken, hasAppSecret: !!s.waAppSecret,
      hasVerifyToken: !!s.whatsappVerifyToken, tgStatus: s.telegramStatus, hasTgToken: !!s.telegramBotToken,
      convs: s._count.conversations, products: s._count.products, orders: s._count.orders,
      created: ago(s.createdAt),
    }));
  }

  const events = await p.channelEvent.findMany({ orderBy: { receivedAt: "desc" }, take: 10 });
  console.log("=== CHANNEL EVENTS (latest 10) ===");
  for (const e of events) {
    let phone = "";
    try { const v = JSON.parse(e.payload); phone = v?.entry?.[0]?.changes?.[0]?.value?.messages?.[0]?.from ?? v?.message?.from?.id ?? ""; } catch {}
    console.log(JSON.stringify({ at: ago(e.receivedAt), channel: e.channel, status: e.status, error: e.error, from: phone, shopId: e.shopId?.slice(-6) }));
  }

  const convs = await p.conversation.findMany({ orderBy: { lastMessageAt: "desc" }, take: 10, include: { messages: { orderBy: { createdAt: "asc" }, select: { role: true, content: true, meta: true } } } });
  console.log("=== CONVERSATIONS (latest 10, with messages) ===");
  for (const c of convs) {
    console.log(JSON.stringify({ name: c.customerName, phone: c.customerPhone, channel: c.channel, status: c.status, simulated: c.simulated, last: ago(c.lastMessageAt), msgs: c.messages.map((m) => `${m.role}: ${m.content.slice(0, 90)}${m.meta ? ` [meta:${m.meta.slice(0, 80)}]` : ""}`) }));
  }

  const out = await p.outboundMessage.findMany({ orderBy: { createdAt: "desc" }, take: 8 });
  console.log("=== OUTBOUND (latest 8) ===");
  for (const o of out) {
    console.log(JSON.stringify({ at: ago(o.createdAt), provider: o.provider, state: o.state, body: o.body.slice(0, 70) }));
  }

  const profs = await p.agentProfile.findMany({ select: { shopId: true, enabled: true, modelName: true, tone: true } });
  console.log("=== AGENT PROFILES ===", JSON.stringify(profs.map((x) => ({ shop: x.shopId.slice(-6), enabled: x.enabled, model: x.modelName }))));

  const meta = await p.systemSetting.findMany({ where: { key: { in: ["ai", "meta"] } } });
  console.log("=== SYSTEM SETTINGS ===");
  for (const m of meta) console.log(m.key, ":", m.value.slice(0, 200));

  await p.$disconnect();
};
main();
