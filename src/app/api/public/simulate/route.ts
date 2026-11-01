import { db } from "@/lib/db";
import { simulateInbound } from "@/lib/whatsapp";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Public customer-side demo: used by the mini shop's "chat with the shop" preview.
 * Runs the exact same pipeline as the real webhook, tagged as simulated.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const slug = String(body?.slug ?? "");
  const text = String(body?.text ?? "").trim();
  const from = String(body?.from ?? "+1 555 9000").slice(0, 24);
  const name = String(body?.name ?? "Customer").slice(0, 40);
  if (!slug || !text) return Response.json({ error: "slug and text are required" }, { status: 400 });

  const shop = await db.shop.findUnique({ where: { slug }, include: { agentProfile: true } });
  if (!shop || !shop.published) return Response.json({ error: "Shop not found" }, { status: 404 });
  if (shop.whatsappStatus !== "connected") {
    return Response.json({ error: "This shop has not connected WhatsApp yet." }, { status: 409 });
  }
  if (!shop.agentProfile?.enabled) {
    return Response.json({ status: "agent_off", message: "The shop assistant is offline right now — the owner will see your message." }, { status: 200 });
  }

  const result = await simulateInbound(shop.id, from, name, text);
  const conversation = await db.conversation.findUnique({ where: { id: result.conversationId }, include: { messages: { orderBy: { createdAt: "asc" }, take: 50 } } });
  return Response.json({
    status: result.status,
    agentReply: result.agentReply ?? null,
    messages: (conversation?.messages ?? []).map((m) => ({ id: m.id, role: m.role, content: m.content, createdAt: m.createdAt })),
  });
}
