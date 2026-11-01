import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const url = new URL(req.url);
  const channel = url.searchParams.get("channel"); // "test" | "whatsapp" | null=all
  const conversations = await db.conversation.findMany({
    where: { shopId: ctx.shop.id, ...(channel ? { channel } : {}) },
    orderBy: { lastMessageAt: "desc" },
    include: { messages: { orderBy: { createdAt: "desc" }, take: 1 }, orders: true },
  });
  return Response.json({
    conversations: conversations.map((c) => ({
      id: c.id,
      customerName: c.customerName,
      customerPhone: c.customerPhone,
      channel: c.channel,
      status: c.status,
      handoffReason: c.handoffReason,
      unreadForOwner: c.unreadForOwner,
      lastMessageAt: c.lastMessageAt,
      lastMessage: c.messages[0] ?? null,
      orderCount: c.orders.length,
    })),
  });
}
