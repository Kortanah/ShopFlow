const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
(async () => {
  // remove the two E2E test conversations + their messages + outbound records + events
  const convs = await db.conversation.findMany({ where: { customerPhone: { in: ["15550009999", "15550008888"] } } });
  for (const c of convs) {
    await db.message.deleteMany({ where: { conversationId: c.id } });
    await db.outboundMessage.deleteMany({ where: { conversationId: c.id } });
    await db.conversation.delete({ where: { id: c.id } });
  }
  const evs = await db.channelEvent.deleteMany({ where: { channel: "whatsapp" } });
  console.log("removed test conversations:", convs.length, "| channel events:", evs.count);
  const left = await db.conversation.count();
  const outs = await db.outboundMessage.count();
  console.log("remaining conversations:", left, "| outbound records:", outs);
  await db.$disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
