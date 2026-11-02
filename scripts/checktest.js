const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
main().then(()=>process.exit(0)).catch(e=>{console.error(e.message);process.exit(1);});
async function main(){
  const t = await db.conversation.findFirst({ where: { channel: "test" }, include: { messages: { orderBy: { createdAt: "asc" } } } });
  if (!t) return console.log("no test conv");
  console.log("test conv simulated:", t.simulated, "msgs:", t.messages.map(m=>`${m.role}:${m.content.slice(0,50)}`));
  const obs = await db.outboundMessage.findMany({ where: { conversationId: t.id }, orderBy: { createdAt: "desc" } });
  for (const o of obs) console.log("outbound:", o.provider, o.state, o.error || "(no error)");
}
