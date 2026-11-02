const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
main().then(() => process.exit(0)).catch((e) => { console.error("ERR:", e.message); process.exit(1); });
async function main() {
  const c = await db.conversation.deleteMany({});
  const m = await db.message.deleteMany({});
  const ob = await db.outboundMessage.deleteMany({});
  const ev = await db.channelEvent.deleteMany({});
  const o = await db.order.deleteMany({});
  console.log("cleaned:", JSON.stringify({ convs: c.count, msgs: m.count, outbounds: ob.count, events: ev.count, orders: o.count }));
}
