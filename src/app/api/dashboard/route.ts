import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [chatsToday, ordersToday, needsYou, newOrders, messagesToday, agentProfile, recentChats, recentOrders] = await Promise.all([
    db.conversation.count({ where: { shopId: ctx.shop.id, channel: { in: ["whatsapp", "telegram"] }, lastMessageAt: { gte: startOfDay } } }),
    db.order.count({ where: { shopId: ctx.shop.id, createdAt: { gte: startOfDay } } }),
    db.conversation.count({ where: { shopId: ctx.shop.id, status: "needs_owner" } }),
    db.order.count({ where: { shopId: ctx.shop.id, status: "new" } }),
    db.message.count({ where: { conversation: { shopId: ctx.shop.id }, createdAt: { gte: startOfDay } } }),
    db.agentProfile.findUnique({ where: { shopId: ctx.shop.id } }),
    db.conversation.findMany({
      where: { shopId: ctx.shop.id, channel: { in: ["whatsapp", "telegram"] } },
      orderBy: { lastMessageAt: "desc" },
      take: 5,
      include: { messages: { orderBy: { createdAt: "desc" }, take: 1 } },
    }),
    db.order.findMany({ where: { shopId: ctx.shop.id }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);

  const revenueToday = await db.order.aggregate({
    _sum: { total: true },
    where: { shopId: ctx.shop.id, createdAt: { gte: startOfDay }, status: { not: "cancelled" } },
  });

  return Response.json({
    stats: {
      chatsToday,
      messagesToday,
      ordersToday,
      revenueToday: revenueToday._sum.total ?? 0,
      needsYou,
      newOrders,
      agentEnabled: agentProfile?.enabled ?? false,
    },
    shop: { name: ctx.shop.name, slug: ctx.shop.slug, published: ctx.shop.published, whatsappStatus: ctx.shop.whatsappStatus, telegramStatus: ctx.shop.telegramStatus },
    recentChats: recentChats.map((c) => ({
      id: c.id,
      customerName: c.customerName,
      channel: c.channel,
      status: c.status,
      lastMessageAt: c.lastMessageAt,
      lastMessage: c.messages[0]?.content ?? "",
    })),
    recentOrders: recentOrders.map((o) => ({ id: o.id, customerName: o.customerName, total: o.total, status: o.status, createdAt: o.createdAt })),
  });
}
