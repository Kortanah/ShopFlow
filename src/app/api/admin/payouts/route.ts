import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * The platform's money view: what every shop has earned through
 * platform-collected payments, what's owed to them right now, and the queue of
 * withdrawal requests waiting to be processed. Marking a request "paid"
 * writes the payout into the ledger so the balance drops; rejecting it
 * releases the amount back to available.
 */
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);

  const [shops, entries, withdrawals, active] = await Promise.all([
    db.shop.findMany({ where: { deletedAt: null }, select: { id: true, name: true, slug: true, currency: true, usePlatformPayments: true }, orderBy: { name: "asc" } }),
    db.ledgerEntry.groupBy({ by: ["shopId", "type", "status"], _sum: { amount: true } }),
    db.withdrawal.findMany({ where: { shop: { deletedAt: null } }, orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 60, include: { shop: { select: { name: true, slug: true, currency: true } } } }),
    db.gatewayConfig.findFirst({ where: { kind: "payment", isActive: true }, select: { provider: true, feePercent: true, label: true } }),
  ]);

  const perShop = shops.map((s) => {
    const rows = entries.filter((e) => e.shopId === s.id);
    const sum = (type: string, status?: string) =>
      rows.filter((e) => e.type === type && (!status || e.status === status)).reduce((acc, e) => acc + (e._sum.amount ?? 0), 0);
    const allWith = (status: string) => rows.filter((e) => e.status === status).reduce((acc, e) => acc + (e._sum.amount ?? 0), 0);
    const balance = sum("sale") + sum("fee") + sum("payout") + sum("adjustment");
    const onHold = sum("sale", "pending") + sum("fee", "pending");
    const pending = withdrawals.filter((w) => w.shopId === s.id && w.status === "pending").reduce((acc, w) => acc + w.amount, 0);
    return {
      id: s.id,
      name: s.name,
      slug: s.slug,
      currency: s.currency,
      usePlatformPayments: s.usePlatformPayments,
      salesGross: Math.round(sum("sale") * 100) / 100,
      fees: Math.round(-sum("fee") * 100) / 100,
      balance: Math.round(balance * 100) / 100,
      onHold: Math.round(onHold * 100) / 100,
      pending: Math.round(pending * 100) / 100,
      // only money the admin has released (minus queued withdrawals) can go out
      owed: Math.round((allWith("available") - pending) * 100) / 100,
    };
  });

  return Response.json({
    gateway: active ? { provider: active.provider, label: active.label, feePercent: active.feePercent } : null,
    shops: perShop,
    withdrawals: withdrawals.map((w) => ({
      id: w.id,
      shop: w.shop.name,
      slug: w.shop.slug,
      amount: w.amount,
      currency: w.currency,
      status: w.status,
      details: w.details ? JSON.parse(w.details) : null,
      adminNote: w.adminNote,
      createdAt: w.createdAt,
      processedAt: w.processedAt,
    })),
  });
}

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const body = await req.json().catch(() => null);
  const id = String(body?.id ?? "");
  const action = String(body?.action ?? "");
  const note = String(body?.note ?? "").trim().slice(0, 300);
  if (!id || !["paid", "rejected"].includes(action)) return jsonError("Invalid action.");

  const w = await db.withdrawal.findFirst({ where: { id, status: "pending" }, include: { shop: { select: { id: true, name: true, currency: true } } } });
  if (!w) return jsonError("That withdrawal isn't pending anymore — refresh and try again.", 409);

  await db.$transaction(async (tx) => {
    await tx.withdrawal.update({ where: { id: w.id }, data: { status: action, adminNote: note || null, processedAt: new Date() } });
    if (action === "paid") {
      // money left the platform's account — record it on the shop's ledger
      await tx.ledgerEntry.create({
        data: { shopId: w.shopId, type: "payout", amount: -w.amount, currency: w.currency, note: `Withdrawal sent to ${w.shop.name}` },
      });
    }
  });

  return Response.json({ ok: true });
}
