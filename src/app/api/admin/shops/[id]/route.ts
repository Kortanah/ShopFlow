import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";
import { slugifySubdomain, validateSubdomain } from "@/lib/channels";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Admin actions on a single shop: publish/unpublish or rename the subdomain. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");

  const data: Record<string, unknown> = {};
  if (typeof body.published === "boolean") data.published = body.published;

  if (body.slug !== undefined) {
    // Admin-only subdomain rename — same validation rules as sign-up.
    // Owners cannot change their subdomain anywhere in the app; this is the
    // single sanctioned path (the owner asked for it that way).
    const slug = slugifySubdomain(String(body.slug));
    const err = validateSubdomain(slug);
    if (err) return jsonError(err, 409);
    const current = await db.shop.findUnique({ where: { id }, select: { slug: true } });
    if (!current) return jsonError("Shop not found.", 404);
    if (slug !== current.slug) {
      const clash = await db.shop.findUnique({ where: { slug } });
      if (clash) return jsonError(`"${slug}" is already taken — choose another web address.`, 409);
      data.slug = slug;
    }
  }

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
