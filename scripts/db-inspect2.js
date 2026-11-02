const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
main().then(() => process.exit(0)).catch((e) => { console.error("ERR:", e.message); process.exit(1); });
async function main() {
  const events = await db.channelEvent.findMany({ orderBy: { receivedAt: "desc" }, take: 20 });
  console.log("CHANNEL_EVENTS(" + events.length + ")");
  for (const e of events) console.log(" ", JSON.stringify({ ch: e.channel, st: e.status, pmid: (e.providerMessageId || "").slice(0, 24), err: (e.error || "").slice(0, 140), at: e.receivedAt.toISOString().slice(5, 16) }));
  const settings = await db.systemSetting.findMany();
  console.log("SYSTEM_SETTINGS", JSON.stringify(settings.map((s) => ({ key: s.key, val: s.value.slice(0, 300) }))));
  const ob = await db.outboundMessage.findMany({ orderBy: { createdAt: "desc" }, take: 10 });
  console.log("OUTBOUND(" + ob.length + ")");
  for (const o of ob) console.log(" ", JSON.stringify({ prov: o.provider, st: o.state, err: (o.error || "").slice(0, 100), at: o.createdAt.toISOString().slice(5, 16) }));
}
