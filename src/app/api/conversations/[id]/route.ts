import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const { id } = await params;
  const conversation = await db.conversation.findFirst({
    where: { id, shopId: ctx.shop.id },
    include: { messages: { orderBy: { createdAt: "asc" } }, orders: true },
  });
  if (!conversation) return jsonError("Conversation not found.", 404);
  await db.conversation.update({ where: { id }, data: { unreadForOwner: 0 } });
  return Response.json({ conversation });
}

/** Take over (status→owner) or hand back to the agent (status→agent). */
export async function PATCH(req: Request, { params }: Params) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const conversation = await db.conversation.findFirst({ where: { id, shopId: ctx.shop.id } });
  if (!conversation) return jsonError("Conversation not found.", 404);

  if (body?.action === "take_over") {
    const updated = await db.conversation.update({
      where: { id },
      data: { status: "owner", handoffReason: null, unreadForOwner: 0 },
    });
    await db.message.create({
      data: {
        conversationId: id,
        role: "system",
        content: `${ctx.user.name ?? "The owner"} joined the chat — the agent stepped back.`,
        meta: JSON.stringify({ system: "take_over" }),
      },
    });
    return Response.json({ conversation: updated });
  }
  if (body?.action === "hand_back") {
    const updated = await db.conversation.update({
      where: { id },
      data: { status: "agent", handoffReason: null, unreadForOwner: 0 },
    });
    await db.message.create({
      data: {
        conversationId: id,
        role: "system",
        content: `${ctx.user.name ?? "The owner"} handed the chat back to the agent.`,
        meta: JSON.stringify({ system: "hand_back" }),
      },
    });
    return Response.json({ conversation: updated });
  }
  return jsonError("Unknown action.");
}
