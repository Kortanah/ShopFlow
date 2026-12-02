import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * The shop owner's money view: everything the platform's Paystack collected on
 * their behalf, the platform fee that was kept, what has been paid out, what
 * is waiting in withdrawal requests, and what they can withdraw right now.
 * Available = sales − fees − payouts − pending withdrawal requests.
 */
export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const shop = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { currency: true, payoutDetails: true, usePlatformPayments: true } });
  if (!shop) return jsonError("Shop not found.", 404);

  const [entries, withdrawals, methods] = await Promise.all([
    db.ledgerEntry.findMany({ where: { shopId: ctx.shop.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.withdrawal.findMany({ where: { shopId: ctx.shop.id }, orderBy: { createdAt: "desc" }, take: 15 }),
    db.payoutMethod.findMany({ where: { shopId: ctx.shop.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] }),
  ]);

  const salesGross = entries.filter((e) => e.type === "sale").reduce((s, e) => s + e.amount, 0);
  const fees = -entries.filter((e) => e.type === "fee").reduce((s, e) => s + e.amount, 0);
  const paidOut = -entries.filter((e) => e.type === "payout").reduce((s, e) => s + e.amount, 0);
  const pending = withdrawals.filter((w) => w.status === "pending").reduce((s, w) => s + w.amount, 0);
  // money the admin hasn't released yet — on the balance, but not withdrawable
  const onHold = entries.filter((e) => e.status === "pending").reduce((s, e) => s + e.amount, 0);
  const available = Math.max(0, Math.round((salesGross - fees - paidOut - pending - onHold) * 100) / 100);

  return Response.json({
    currency: shop.currency,
    usePlatformPayments: shop.usePlatformPayments,
    payoutDetails: shop.payoutDetails ? JSON.parse(shop.payoutDetails) : null,
    payoutMethods: methods.map((m) => ({
      id: m.id, type: m.type, holderName: m.holderName, bankName: m.bankName, accountNumber: m.accountNumber,
      network: m.network, phoneNumber: m.phoneNumber, isDefault: m.isDefault,
    })),
    totals: { salesGross: Math.round(salesGross * 100) / 100, fees: Math.round(fees * 100) / 100, paidOut: Math.round(paidOut * 100) / 100, pending: Math.round(pending * 100) / 100, onHold: Math.round(onHold * 100) / 100, available },
    entries: entries.map((e) => ({ id: e.id, type: e.type, status: e.status, amount: e.amount, currency: e.currency, note: e.note, createdAt: e.createdAt })),
    withdrawals: withdrawals.map((w) => ({ id: w.id, amount: w.amount, currency: w.currency, status: w.status, adminNote: w.adminNote, createdAt: w.createdAt, processedAt: w.processedAt })),
  });
}
