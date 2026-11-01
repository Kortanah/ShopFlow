import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Recent webhook channel events + outbound deliveries across all shops. */
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const [events, outbound] = await Promise.all([
    db.channelEvent.findMany({
      orderBy: { receivedAt: "desc" },
      take: 30,
      select: { id: true, channel: true, providerMessageId: true, status: true, error: true, receivedAt: true, shop: { select: { name: true, slug: true } } },
    }),
    db.outboundMessage.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, provider: true, state: true, body: true, createdAt: true, shop: { select: { name: true, slug: true } } },
    }),
  ]);
  return Response.json({ events, outbound });
}
