# One-shot: withdrawals POST takes a saved payout method; earnings returns methods.
p = "src/app/api/shop/withdrawals/route.ts"
s = open(p).read()
s = s.replace(
    '''/**
 * The shop calls for its money: a withdrawal request the platform reviews and
 * processes. The payout instructions snapshot with the request; the amount is
 * capped at the available balance. An admin marks it paid (a payout ledger
 * entry drops the balance) or rejects it (nothing moves).
 */''',
    '''/**
 * The shop calls for its money: a withdrawal request the platform reviews and
 * processes. The chosen payout method is snapshotted onto the request (the
 * method list can change later — the request remembers what was asked for);
 * the amount is capped at the available balance. An admin marks it paid (a
 * payout ledger entry drops the balance) or rejects it (nothing moves).
 */'''
)
s = s.replace(
    '''  const body = await req.json().catch(() => null);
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
  if (details.accountNumber.length < 4 && details.mobileMoney.length < 6) return jsonError("Add a bank account or mobile money number so we can send your money.");''',
    '''  const body = await req.json().catch(() => null);
  const amount = Math.round(Number(body?.amount ?? 0) * 100) / 100;
  const note = String(body?.note ?? "").trim().slice(0, 300);

  const shop = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { currency: true, usePlatformPayments: true } });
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
      };'''
)
s = s.replace(
    '''  const [withdrawal] = await Promise.all([
    db.withdrawal.create({
      data: { shopId: ctx.shop.id, amount, currency: shop.currency, status: "pending", details: JSON.stringify(details) },
    }),
    db.shop.update({ where: { id: ctx.shop.id }, data: { payoutDetails: JSON.stringify(details) } }),
  ]);''',
    '''  const [withdrawal] = await Promise.all([
    db.withdrawal.create({
      data: { shopId: ctx.shop.id, amount, currency: shop.currency, status: "pending", details: JSON.stringify(details) },
    }),
    db.payoutMethod.update({ where: { id: method.id }, data: { isDefault: true } }).then(() => db.payoutMethod.updateMany({ where: { shopId: ctx.shop.id, id: { not: method.id } }, data: { isDefault: false } })),
  ]);'''
)
open(p, "w").write(s)
print("withdrawals:", "payoutMethodId" in s and "payoutMethod" in s)

# ── earnings: include payout methods ──
p = "src/app/api/shop/earnings/route.ts"
s = open(p).read()
s = s.replace(
    '''  const shop = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { currency: true, payoutDetails: true, usePlatformPayments: true } });
  if (!shop) return jsonError("Shop not found.", 404);

  const [entries, withdrawals] = await Promise.all([
    db.ledgerEntry.findMany({ where: { shopId: ctx.shop.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.withdrawal.findMany({ where: { shopId: ctx.shop.id }, orderBy: { createdAt: "desc" }, take: 15 }),
  ]);''',
    '''  const shop = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { currency: true, payoutDetails: true, usePlatformPayments: true } });
  if (!shop) return jsonError("Shop not found.", 404);

  const [entries, withdrawals, methods] = await Promise.all([
    db.ledgerEntry.findMany({ where: { shopId: ctx.shop.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.withdrawal.findMany({ where: { shopId: ctx.shop.id }, orderBy: { createdAt: "desc" }, take: 15 }),
    db.payoutMethod.findMany({ where: { shopId: ctx.shop.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] }),
  ]);'''
)
s = s.replace(
    '''    payoutDetails: shop.payoutDetails ? JSON.parse(shop.payoutDetails) : null,''',
    '''    payoutDetails: shop.payoutDetails ? JSON.parse(shop.payoutDetails) : null,
    payoutMethods: methods.map((m) => ({
      id: m.id, type: m.type, holderName: m.holderName, bankName: m.bankName, accountNumber: m.accountNumber,
      network: m.network, phoneNumber: m.phoneNumber, isDefault: m.isDefault,
    })),'''
)
open(p, "w").write(s)
print("earnings:", "payoutMethods" in s)
