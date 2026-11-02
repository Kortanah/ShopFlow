const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
async function main() {
  const shops = await db.shop.findMany({
    select: { id: true, name: true, slug: true, whatsappStatus: true, whatsappNumber: true, waPhoneNumberId: true, waAccessToken: true, waAppSecret: true, telegramBotToken: true, whatsappVerifyToken: true },
  });
  for (const s of shops) {
    console.log("SHOP", JSON.stringify({
      id: s.id.slice(-8), name: s.name, slug: s.slug, waStatus: s.whatsappStatus, number: s.whatsappNumber,
      phoneId: s.waPhoneNumberId ? s.waPhoneNumberId.slice(0, 8) + "…" : null,
      hasToken: !!s.waAccessToken, tokenTail: s.waAccessToken ? s.waAccessToken.slice(-6) : null,
      hasAppSecret: !!s.waAppSecret, hasTg: !!s.telegramBotToken, hasVerify: !!s.whatsappVerifyToken,
    }));
  }
  const profiles = await db.agentProfile.findMany({ select: { shopId: true, enabled: true, modelName: true, tone: true } });
  console.log("AGENT_PROFILES", JSON.stringify(profiles.map((p) => ({ shop: p.shopId.slice(-6), enabled: p.enabled, model: p.modelName }))));
  const convs = await db.conversation.findMany({ select: { id: true, shopId: true, customerName: true, customerPhone: true, channel: true, status: true, simulated: true, createdAt: true, _count: { select: { messages: true } } }, orderBy: { createdAt: "desc" }, take: 30 });
  console.log("CONVERSATIONS(" + convs.length + ")");
  for (const c of convs) console.log(" ", JSON.stringify({ id: c.id.slice(-8), shop: c.shopId.slice(-6), name: c.customerName, phone: c.customerPhone, ch: c.channel, st: c.status, sim: c.simulated, msgs: c._count.messages, at: c.createdAt.toISOString().slice(5, 16) }));
  const events = await db.channelEvent.findMany({ orderBy: { createdAt: "desc" }, take: 25 });
  console.log("CHANNEL_EVENTS(" + events.length + ")");
  for (const e of events) console.log(" ", JSON.stringify({ ch: e.channel, st: e.status, pmid: (e.providerMessageId || "").slice(0, 24), err: (e.error || "").slice(0, 140), at: e.createdAt.toISOString().slice(5, 16) }));
  const settings = await db.systemSetting.findMany();
  console.log("SYSTEM_SETTINGS", JSON.stringify(settings.map((s) => ({ key: s.key, val: s.value.slice(0, 200) }))));
}
main().finally(() => process.exit(0));
