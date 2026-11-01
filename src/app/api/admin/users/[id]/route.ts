import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Update a user: promote/demote admin, suspend/restore. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");

  const target = await db.user.findUnique({ where: { id } });
  if (!target) return jsonError("User not found.", 404);

  const data: Record<string, unknown> = {};
  if (body.role === "admin" || body.role === "user") {
    // Guard: an admin cannot demote/suspend themselves (avoid lockout).
    if (target.id === admin.id && body.role !== "admin") return jsonError("You cannot remove your own admin role.");
    data.role = body.role;
  }
  if (typeof body.suspended === "boolean") {
    if (target.id === admin.id && body.suspended) return jsonError("You cannot suspend your own account.");
    data.suspended = body.suspended;
    if (body.suspended) {
      // kick active sessions immediately
      await db.session.deleteMany({ where: { userId: target.id } });
    }
  }
  if (!Object.keys(data).length) return jsonError("Nothing to update.");

  const user = await db.user.update({
    where: { id },
    data,
    select: { id: true, email: true, name: true, role: true, suspended: true },
  });
  return Response.json({ user });
}

/** Delete a user entirely (cascades shops they own). */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const { id } = await params;
  if (id === admin.id) return jsonError("You cannot delete your own account.");
  const target = await db.user.findUnique({ where: { id } });
  if (!target) return jsonError("User not found.", 404);
  await db.user.delete({ where: { id } });
  return Response.json({ ok: true });
}
