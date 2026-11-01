import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** User management for the developer admin. */
export async function GET(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();

  const users = await db.user.findMany({
    where: q ? { OR: [{ email: { contains: q } }, { name: { contains: q } }] } : undefined,
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true, email: true, name: true, role: true, suspended: true, provider: true, createdAt: true,
      memberships: { select: { role: true, shop: { select: { name: true, slug: true } } } },
      _count: { select: { sessions: true } },
    },
  });
  return Response.json({ users });
}
