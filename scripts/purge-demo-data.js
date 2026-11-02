/**
 * One-time purge of simulated/demo runtime data (Phase W2).
 * Removes: conversations, messages, channel events, outbound messages,
 * and the seeded demo orders. Products/catalog stay — they are editable
 * content the owner manages in the Shop builder, not message traffic.
 */
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
main().then(() => process.exit(0)).catch((e) => { console.error("ERR:", e.message); process.exit(1); });
async function main() {
  const [msgs, convs, events, outbounds, orders] = await Promise.all([
    db.message.count(), db.conversation.count(), db.channelEvent.count(), db.outboundMessage.count(), db.order.count(),
  ]);
  console.log(`before: messages=${msgs} conversations=${convs} channelEvents=${events} outbound=${outbounds} orders=${orders}`);
  // child rows first (SQLite, explicit cascade)
  const r1 = await db.message.deleteMany({});
  const r2 = await db.outboundMessage.deleteMany({});
  const r3 = await db.channelEvent.deleteMany({});
  const r4 = await db.conversation.deleteMany({});
  const r5 = await db.order.deleteMany({});
  console.log(`deleted: messages=${r1.count} outbound=${r2.count} events=${r3.count} conversations=${r4.count} orders=${r5.count}`);
  const after = await db.$transaction([db.message.count(), db.conversation.count(), db.channelEvent.count(), db.outboundMessage.count(), db.order.count()]);
  console.log("after (msg/conv/event/out/order):", after.join("/"));
}
