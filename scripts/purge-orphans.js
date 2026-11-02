const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
main().then(()=>process.exit(0)).catch(e=>{console.error(e.message);process.exit(1);});
async function main(){
  const convs = await db.conversation.findMany({ select: { id: true } });
  const ids = new Set(convs.map(c=>c.id));
  const obs = await db.outboundMessage.findMany({ select: { id: true, conversationId: true } });
  const orphans = obs.filter(o=>!ids.has(o.conversationId)).map(o=>o.id);
  const r = await db.outboundMessage.deleteMany({ where: { id: { in: orphans } } });
  const m = await db.message.deleteMany({ where: { conversationId: { notIn: [...ids] } } });
  console.log("orphan outbounds removed:", r.count, "orphan messages:", m.count);
  const left = await db.$transaction([db.conversation.count(), db.message.count(), db.outboundMessage.count(), db.channelEvent.count(), db.order.count()]);
  console.log("final counts conv/msg/out/event/order:", left.join("/"));
}
