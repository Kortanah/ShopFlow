import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { notify } from "@/lib/notify";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * The shop calls for its money: a withdrawal request the platform reviews and
 * processes. The chosen payout method is snapshotted onto the request (the
 * method list can change later — the request remembers what was asked for);
 * the amount is capped at the available balance. An admin marks it paid (a
 * payout ledger entry drops the balance) or rejects it (nothing moves).
 */
export async function POST(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  const amount = Math.round(Number(body?.amount ?? 0) * 100) / 100;
  const note = String(body?.note ?? "").trim().slice(0, 300);

  const shop = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { name: true, currency: true, usePlatformPayments: true } });
  if (!shop) return jsonError("Shop not found.", 404);
  if (!shop.usePlatformPayments) return jsonError("Your shop collects payments with its own gateway keys — money goes straight to you, so there's nothing to withdraw here.");
  if (!amount || amount < 1) return jsonError("Enter the amount you want to withdraw.");

  // the money goes to a saved payout method — bank account or mobile money wallet
  const method = await db.payoutMethod.findFirst({ where: { id: String(body?.payoutMethodId ?? ""), shopId: ctx.shop.id } });
  if (!method) return jsonError("Pick a payout method so we know where to send the money.");
  const details = method.type === "bank"
    ? {
        type: "bank",
        holderName: method.holderName,
        bankName: method.bankName ?? "",
        accountNumber: method.accountNumber ?? "",
        accountName: method.holderName, // legacy display key
        mobileMoney: "",
        note,
      }
    : {
        type: "momo",
        holderName: method.holderName,
        bankName: "",
        accountNumber: "",
        accountName: method.holderName, // legacy display key
        mobileMoney: [method.network, method.phoneNumber].filter(Boolean).join(" ") || method.phoneNumber || "",
        network: method.network ?? "",
        phoneNumber: method.phoneNumber ?? "",
        note,
      };

  // compute available the same way the earnings view does
  const [entries, withdrawals] = await Promise.all([
    // only money the admin has released counts toward what can be withdrawn
    db.ledgerEntry.aggregate({ where: { shopId: ctx.shop.id, status: "available" }, _sum: { amount: true } }),
    db.withdrawal.aggregate({ where: { shopId: ctx.shop.id, status: "pending" }, _sum: { amount: true } }),
  ]);
  const balance = entries._sum.amount ?? 0;
  const pending = withdrawals._sum.amount ?? 0;
  const available = Math.round((balance - pending) * 100) / 100;
  if (amount > available) return jsonError(`You can withdraw up to ${available.toFixed(2)} ${shop.currency} right now.`);

  await notify({ audience: "admin", kind: "withdrawal_requested", title: `${shop.name} requested a withdrawal — ${shop.currency} ${amount.toFixed(2)}`, body: "Review it in the Payouts tab.", href: "/admin" });

  const [withdrawal] = await Promise.all([
    db.withdrawal.create({
      data: { shopId: ctx.shop.id, amount, currency: shop.currency, status: "pending", details: JSON.stringify(details) },
    }),
    db.payoutMethod.update({ where: { id: method.id }, data: { isDefault: true } }).then(() => db.payoutMethod.updateMany({ where: { shopId: ctx.shop.id, id: { not: method.id } }, data: { isDefault: false } })),
  ]);

  return Response.json({ ok: true, withdrawal: { id: withdrawal.id, amount: withdrawal.amount, currency: withdrawal.currency, status: withdrawal.status }, available });
}
