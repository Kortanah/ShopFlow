import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

const STATUSES = ["new", "confirmed", "fulfilled", "cancelled"];

/** Admin edit on a single order: the status workflow. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");
  const status = String(body.status ?? "");
  if (!STATUSES.includes(status)) return jsonError(`Status must be one of: ${STATUSES.join(", ")}.`);
  const existing = await db.order.findUnique({ where: { id }, select: { id: true } });
  if (!existing) return jsonError("Order not found.", 404);
  const order = await db.order.update({ where: { id }, data: { status } });
  return Response.json({ ok: true, order: { id: order.id, status: order.status } });
}
