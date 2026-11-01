import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Admin actions on a single shop: publish/unpublish or delete. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");

  const data: Record<string, unknown> = {};
  if (typeof body.published === "boolean") data.published = body.published;
  if (!Object.keys(data).length) return jsonError("Nothing to update.");

  const shop = await db.shop.update({
    where: { id },
    data,
    select: { id: true, name: true, slug: true, published: true },
  });
  return Response.json({ shop });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const { id } = await params;
  await db.shop.delete({ where: { id } });
  return Response.json({ ok: true });
}
