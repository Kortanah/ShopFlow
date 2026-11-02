/** Restore the demo's flagship "Needs you" state for Priya's conversation. */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const conv = await prisma.conversation.findFirst({
    where: { customerName: "Priya R." },
    include: { messages: true },
  });
  if (!conv) return console.log("no conv");
  await prisma.conversation.update({
    where: { id: conv.id },
    data: { status: "needs_owner", handoffReason: "Customer is upset — delivery arrived late, asked for a refund (rule: refunds → owner).", unreadForOwner: 1 },
  });
  // remove owner session artifacts from the demo conversation
  await prisma.message.deleteMany({
    where: { conversationId: conv.id, OR: [{ role: "owner" }, { content: { contains: "joined the chat" } }] },
  });
  console.log("Priya conversation restored to needs_owner");
}

main().finally(() => prisma.$disconnect());
