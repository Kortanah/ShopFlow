import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";
import { getAiSettings } from "@/lib/agent";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Platform overview for the hidden developer admin. */
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);

  const [recentUsers, recentShops, conversations, orders, messages, events, outbound, ai, userCount, shopCount, needsOwner] = await Promise.all([
    db.user.findMany({ orderBy: { createdAt: "desc" }, take: 6, select: { id: true, email: true, name: true, role: true, suspended: true, createdAt: true } }),
    db.shop.findMany({ orderBy: { createdAt: "desc" }, take: 6, select: { id: true, name: true, slug: true, published: true, whatsappStatus: true, telegramStatus: true, createdAt: true } }),
    db.conversation.count(),
    db.order.count(),
    db.message.count(),
    db.channelEvent.count(),
    db.outboundMessage.count(),
    getAiSettings(),
    db.user.count(),
    db.shop.count(),
    db.conversation.count({ where: { status: "needs_owner" } }),
  ]);

  const totals = await db.order.aggregate({ _sum: { total: true } });

  return Response.json({
    stats: {
      users: userCount,
      shops: shopCount,
      conversations,
      orders,
      revenue: totals._sum.total ?? 0,
      messages,
      events,
      outbound,
      needsOwner,
    },
    recentUsers,
    recentShops,
    ai,
  });
}
