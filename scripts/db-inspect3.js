const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
main().then(() => process.exit(0)).catch((e) => { console.error("ERR:", e.message); process.exit(1); });
async function main() {
  const users = await db.user.findMany({ select: { id: true, email: true, name: true, role: true, suspended: true, createdAt: true } });
  console.log("USERS(" + users.length + ")");
  for (const u of users) console.log(" ", JSON.stringify({ email: u.email, name: u.name, role: u.role, at: u.createdAt.toISOString().slice(0, 10) }));
  const mems = await db.shopMember.findMany({ select: { userId: true, shopId: true, role: true } });
  const shops = await db.shop.findMany({ select: { id: true, name: true } });
  const name = Object.fromEntries(shops.map((s) => [s.id, s.name]));
  console.log("MEMBERSHIPS");
  for (const m of mems) console.log(" ", JSON.stringify({ shop: name[m.shopId], userId: m.userId.slice(-6), role: m.role }));
  const orders = await db.order.findMany({ select: { id: true, shopId: true, customerName: true, total: true, status: true, source: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 12 });
  console.log("ORDERS(" + orders.length + ")");
  for (const o of orders) console.log(" ", JSON.stringify({ shop: name[o.shopId], who: o.customerName, total: o.total, st: o.status, src: o.source, at: o.createdAt.toISOString().slice(5, 16) }));
  const counts = await db.$transaction([db.product.count(), db.message.count(), db.conversation.count()]);
  console.log("COUNTS products/messages/conversations:", counts.join("/"));
}
