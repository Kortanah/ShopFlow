import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { sendOutbound } from "@/lib/whatsapp";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Owner sends a manual message (only allowed when the owner holds the chat). */
export async function POST(req: Request, { params }: Params) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const text = String(body?.text ?? "").trim();
  if (!text) return jsonError("Message is empty.");

  const conversation = await db.conversation.findFirst({ where: { id, shopId: ctx.shop.id } });
  if (!conversation) return jsonError("Conversation not found.", 404);
  if (conversation.status !== "owner") return jsonError("Take over the chat before replying.", 409);

  const message = await sendOutbound({
    shopId: ctx.shop.id,
    conversationId: id,
    role: "owner",
    body: text,
  });
  await db.conversation.update({ where: { id }, data: { lastMessageAt: new Date() } });
  return Response.json({ message });
}
