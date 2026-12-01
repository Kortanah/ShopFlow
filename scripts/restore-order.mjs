import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();
const order = await prisma.order.findFirst({ where: { status: "cancelled", stockRestored: true }, orderBy: { updatedAt: "desc" } });
if (order) {
  const items = JSON.parse(order.items);
  for (const it of items) {
    if (it.productId) await prisma.product.update({ where: { id: it.productId }, data: { stock: { decrement: it.qty } } });
  }
  await prisma.order.update({ where: { id: order.id }, data: { status: "new", stockRestored: false } });
  console.log("restored", order.id);
} else console.log("nothing to restore");
await prisma.$disconnect();
