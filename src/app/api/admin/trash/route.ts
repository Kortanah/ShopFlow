import { dbRaw } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * The platform TRASH: everything any user or admin deleted, kept (not destroyed)
 * for admin inspection. Restore puts a row back into active use; purge removes
 * it permanently.
 */

/** Whitelist of models the trash endpoint can touch. */
const TRASH_MODELS = ["User", "Shop", "Product", "Order", "Conversation", "GatewayConfig", "Sheet"] as const;
type TrashModel = (typeof TRASH_MODELS)[number];

const SUMMARIES: Record<TrashModel, { select: Record<string, unknown>; label: (row: Record<string, unknown>) => string }> = {
  User: {
    select: { email: true, name: true, role: true, createdAt: true },
    label: (r) => String(r.name ?? r.email),
  },
  Shop: {
    select: { name: true, slug: true, createdAt: true },
    label: (r) => `${String(r.name)} (${String(r.slug)})`,
  },
  Product: {
    select: { name: true, price: true, createdAt: true, shop: { select: { name: true } } },
    label: (r) => String(r.name),
  },
  Order: {
    select: { customerName: true, total: true, createdAt: true, shop: { select: { name: true } } },
    label: (r) => `Order — ${String(r.customerName)}`,
  },
  Conversation: {
    select: { customerName: true, channel: true, createdAt: true, shop: { select: { name: true } } },
    label: (r) => `${String(r.customerName)} (${String(r.channel)})`,
  },
  GatewayConfig: {
    select: { kind: true, provider: true, label: true, createdAt: true },
    label: (r) => `${String(r.label || r.provider)} (${String(r.kind)})`,
  },
  Sheet: {
    select: { name: true, shop: { select: { name: true } } },
    label: (r) => String(r.name),
  },
};

function assertModel(model: unknown): TrashModel {
  const m = String(model ?? "");
  if (!(TRASH_MODELS as readonly string[]).includes(m)) throw new Error("Unknown trash model.");
  return m as TrashModel;
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);

  const groups = await Promise.all(
    TRASH_MODELS.map(async (model) => {
      const rows = (await (dbRaw as unknown as Record<string, { findMany: (a: unknown) => Promise<Record<string, unknown>[]> }>)[model].findMany({
        where: { deletedAt: { not: null } },
        orderBy: { deletedAt: "desc" },
        take: 200,
        select: { ...SUMMARIES[model].select, id: true, deletedAt: true },
      })) as Record<string, unknown>[];
      return {
        model,
        rows: rows.map((r) => ({
          id: String(r.id),
          label: SUMMARIES[model].label(r),
          detail:
            r.shop && typeof r.shop === "object" ? String((r.shop as { name?: string }).name ?? "") : String(r.email ?? r.slug ?? ""),
          deletedAt: r.deletedAt as string,
        })),
      };
    })
  );
  return Response.json({ groups });
}

/** Restore a trashed row (admin only). */
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const body = await req.json().catch(() => null);
  const model = assertModel(body?.model);
  const id = String(body?.id ?? "");
  if (!id) return jsonError("Missing id.");

  const restored = await dbRaw[model].updateMany({ where: { id, deletedAt: { not: null } }, data: { deletedAt: null } });
  if (!restored.count) return jsonError("Row not found in trash.", 404);
  return Response.json({ ok: true, restored: restored.count });
}

/** Purge forever (admin only). */
export async function DELETE(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const body = await req.json().catch(() => null);
  const model = assertModel(body?.model);
  const id = String(body?.id ?? "");
  if (!id) return jsonError("Missing id.");

  // relations that would block a hard delete (cascades cover most; do a best-effort cleanup)
  try {
    await dbRaw[model].delete({ where: { id } });
  } catch {
    // FK constraint — soft rows must go first; purge children then retry once
    return jsonError("This row still has linked records. Restore it instead, or purge its shop first.", 409);
  }
  return Response.json({ ok: true });
}
