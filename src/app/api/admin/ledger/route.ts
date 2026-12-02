import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The platform's transaction ledger — every entry: money in from customers,
 * platform fees kept, payouts sent out, and what's on hold awaiting release.
 */
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);

  const entries = await db.ledgerEntry.findMany({
    orderBy: { createdAt: "desc" },
    take: 300,
    include: { shop: { select: { name: true, slug: true } } },
  });

  return Response.json({
    summary: {
      totalIn: r2(entries.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0)),
      totalOut: r2(entries.filter((e) => e.amount < 0).reduce((s, e) => s - e.amount, 0)),
      fees: r2(-entries.filter((e) => e.type === "fee").reduce((s, e) => s + e.amount, 0)),
      held: r2(entries.filter((e) => e.status === "pending").reduce((s, e) => s + e.amount, 0)),
    },
    entries: entries.map((e) => ({
      id: e.id,
      type: e.type,
      status: e.status,
      amount: e.amount,
      currency: e.currency,
      note: e.note,
      orderId: e.orderId,
      createdAt: e.createdAt,
      shop: { name: e.shop.name, slug: e.shop.slug },
    })),
  });
}

/** Release held entries — the shop can then withdraw that money. */
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const body = await req.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? (body.ids as unknown[]).map((v) => String(v)).filter(Boolean) : [];
  if (!ids.length) return jsonError("Pick at least one ledger entry to release.");

  const res = await db.ledgerEntry.updateMany({ where: { id: { in: ids }, status: "pending" }, data: { status: "available" } });
  return Response.json({ ok: true, released: res.count });
}
