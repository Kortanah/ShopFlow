import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** All shops with usage counts for the developer admin. */
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const shops = await db.shop.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true, name: true, slug: true, published: true, whatsappStatus: true, telegramStatus: true,
      createdAt: true, logoUrl: true,
      members: { select: { user: { select: { email: true, name: true } } } },
      _count: { select: { products: true, conversations: true, orders: true } },
    },
  });
  return Response.json({ shops });
}
