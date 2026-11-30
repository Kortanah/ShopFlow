import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * The shop calls for its money: a withdrawal request the platform reviews and
 * processes. The payout instructions snapshot with the request; the amount is
 * capped at the available balance. An admin marks it paid (a payout ledger
 * entry drops the balance) or rejects it (nothing moves).
 */
export async function POST(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  const amount = Math.round(Number(body?.amount ?? 0) * 100) / 100;
  const details = {
    bankName: String(body?.bankName ?? "").trim().slice(0, 120),
    accountNumber: String(body?.accountNumber ?? "").trim().slice(0, 60),
    accountName: String(body?.accountName ?? "").trim().slice(0, 120),
    mobileMoney: String(body?.mobileMoney ?? "").trim().slice(0, 120),
    note: String(body?.note ?? "").trim().slice(0, 300),
  };

  const shop = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { currency: true, usePlatformPayments: true } });
  if (!shop) return jsonError("Shop not found.", 404);
  if (!shop.usePlatformPayments) return jsonError("Your shop collects payments with its own Paystack — money goes straight to you, so there's nothing to withdraw here.");
  if (!amount || amount < 1) return jsonError("Enter the amount you want to withdraw.");
  if (details.accountNumber.length < 4 && details.mobileMoney.length < 6) return jsonError("Add a bank account or mobile money number so we can send your money.");

  // compute available the same way the earnings view does
  const [entries, withdrawals] = await Promise.all([
    db.ledgerEntry.aggregate({ where: { shopId: ctx.shop.id }, _sum: { amount: true } }),
    db.withdrawal.aggregate({ where: { shopId: ctx.shop.id, status: "pending" }, _sum: { amount: true } }),
  ]);
  const balance = entries._sum.amount ?? 0;
  const pending = withdrawals._sum.amount ?? 0;
  const available = Math.round((balance - pending) * 100) / 100;
  if (amount > available) return jsonError(`You can withdraw up to ${available.toFixed(2)} ${shop.currency} right now.`);

  const [withdrawal] = await Promise.all([
    db.withdrawal.create({
      data: { shopId: ctx.shop.id, amount, currency: shop.currency, status: "pending", details: JSON.stringify(details) },
    }),
    db.shop.update({ where: { id: ctx.shop.id }, data: { payoutDetails: JSON.stringify(details) } }),
  ]);

  return Response.json({ ok: true, withdrawal: { id: withdrawal.id, amount: withdrawal.amount, currency: withdrawal.currency, status: withdrawal.status }, available });
}
