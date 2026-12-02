import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { runAgent, getLlmFailure } from "@/lib/agent";
import { sendOutbound } from "@/lib/whatsapp";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Owner's sandbox "Test chat" — talks to the agent before it goes live. Never reaches customers. */
export async function POST(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  const text = String(body?.text ?? "").trim();
  if (!text) return jsonError("Message is empty.");

  // find or create the owner's test conversation
  let test = await db.conversation.findFirst({
    where: { shopId: ctx.shop.id, channel: "test" },
    orderBy: { createdAt: "desc" },
  });
  if (!test) {
    test = await db.conversation.create({
      data: { shopId: ctx.shop.id, customerName: "Test chat", customerPhone: "test-local", channel: "test", simulated: true },
    });
  }
  if (test.status !== "agent") {
    await db.conversation.update({ where: { id: test.id }, data: { status: "agent", handoffReason: null } });
  }

  const profile = await db.agentProfile.findUnique({ where: { shopId: ctx.shop.id } });
  if (profile && !profile.enabled) {
    return jsonError("The agent is paused — turn it on in the Agent brain page.", 409);
  }

  await db.message.create({ data: { conversationId: test.id, role: "customer", content: text } });
  await db.conversation.update({ where: { id: test.id }, data: { lastMessageAt: new Date() } });

  const run = await runAgent(ctx.shop.id, test.id, { isTest: true });
  const message = await sendOutbound({
    shopId: ctx.shop.id,
    conversationId: test.id,
    role: "agent",
    body: run.reply,
    channel: "test", // sandbox — never a real provider delivery
    meta: { trace: run.trace, handoff: run.handoff },
  });

  // when the AI provider is the problem, say so — the owner can then ping the
  // platform admin instead of wondering why the bot "doesn't respond"
  const failure = getLlmFailure();
  const providerError =
    run.trace.rounds > 0 && /trouble answering/i.test(run.reply) && failure
      ? { provider: failure.provider, error: failure.error }
      : null;

  return Response.json({
    conversationId: test.id,
    reply: run.reply,
    trace: run.trace,
    handoff: run.handoff,
    providerError,
    messageId: message.id,
  });
}

/** Reset the test chat. */
export async function DELETE() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  await db.conversation.deleteMany({ where: { shopId: ctx.shop.id, channel: "test" } });
  return Response.json({ ok: true });
}
