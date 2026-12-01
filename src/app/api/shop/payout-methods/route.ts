import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads/writes session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Saved payout destinations — the shop keeps several bank accounts and/or
 * mobile money wallets and picks one per withdrawal. Bank accounts move with
 * the bank + account number + the name on the bank; mobile money wallets move
 * with the network + wallet number + the name the wallet is registered to.
 */

const publicMethod = (m: {
  id: string; type: string; holderName: string; bankName: string | null; accountNumber: string | null; network: string | null; phoneNumber: string | null; isDefault: boolean;
}) => ({
  id: m.id,
  type: m.type,
  holderName: m.holderName,
  bankName: m.bankName,
  accountNumber: m.accountNumber,
  network: m.network,
  phoneNumber: m.phoneNumber,
  isDefault: m.isDefault,
});

async function listMethods(shopId: string) {
  const methods = await db.payoutMethod.findMany({ where: { shopId }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
  return methods.map(publicMethod);
}

export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);

  // one-time import: shops that saved a single payout details block before
  // multiple methods existed keep working — lift it into proper methods.
  const shop = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { payoutDetails: true } });
  const legacy = shop?.payoutDetails ? (JSON.parse(shop.payoutDetails) as Record<string, string>) : null;
  const count = await db.payoutMethod.count({ where: { shopId: ctx.shop.id } });
  if (legacy && count === 0) {
    const created: { type: string }[] = [];
    if (legacy.bankName || legacy.accountNumber) {
      await db.payoutMethod.create({
        data: {
          shopId: ctx.shop.id,
          type: "bank",
          holderName: legacy.accountName || "Bank account",
          bankName: legacy.bankName || null,
          accountNumber: legacy.accountNumber || null,
          isDefault: true,
        },
      });
      created.push({ type: "bank" });
    }
    if (legacy.mobileMoney) {
      await db.payoutMethod.create({
        data: {
          shopId: ctx.shop.id,
          type: "momo",
          holderName: legacy.accountName || "Mobile money",
          phoneNumber: legacy.mobileMoney,
          network: null,
          isDefault: created.length === 0,
        },
      });
    }
  }

  return Response.json({ methods: await listMethods(ctx.shop.id) });
}

/** Add or update a payout method. First method becomes the default automatically. */
export async function POST(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  const type = body?.type === "momo" ? "momo" : body?.type === "bank" ? "bank" : null;
  if (!type) return jsonError("Choose bank account or mobile money.");

  const holderName = String(body?.holderName ?? "").trim().slice(0, 120);
  const bankName = String(body?.bankName ?? "").trim().slice(0, 120) || null;
  const accountNumber = String(body?.accountNumber ?? "").trim().slice(0, 60) || null;
  const network = String(body?.network ?? "").trim().slice(0, 60) || null;
  const phoneNumber = String(body?.phoneNumber ?? "").trim().slice(0, 24) || null;
  const isDefault = Boolean(body?.isDefault);

  if (!holderName) return jsonError(type === "bank" ? "Enter the name on the bank account." : "Enter the name the mobile money wallet is registered to.");
  if (type === "bank") {
    if (!bankName) return jsonError("Enter the bank's name (e.g. GCB Bank).");
    if (!accountNumber || accountNumber.length < 4) return jsonError("Enter the account number.");
  } else {
    if (!phoneNumber || phoneNumber.replace(/[^0-9]/g, "").length < 6) return jsonError("Enter the mobile money number.");
  }

  const existingCount = await db.payoutMethod.count({ where: { shopId: ctx.shop.id } });
  const data = {
    type,
    holderName,
    bankName: type === "bank" ? bankName : null,
    accountNumber: type === "bank" ? accountNumber : null,
    network: type === "momo" ? network : null,
    phoneNumber: type === "momo" ? phoneNumber : null,
  };

  if (body?.id) {
    const row = await db.payoutMethod.findFirst({ where: { id: String(body.id), shopId: ctx.shop.id } });
    if (!row) return jsonError("That payout method no longer exists.");
    await db.payoutMethod.update({ where: { id: row.id }, data });
  } else {
    await db.payoutMethod.create({ data: { shopId: ctx.shop.id, ...data, isDefault: isDefault || existingCount === 0 } });
  }
  if (isDefault) {
    const row = body?.id
      ? await db.payoutMethod.findFirst({ where: { id: String(body.id), shopId: ctx.shop.id } })
      : await db.payoutMethod.findFirst({ where: { shopId: ctx.shop.id }, orderBy: { createdAt: "desc" } });
    if (row) {
      await db.payoutMethod.updateMany({ where: { shopId: ctx.shop.id, id: { not: row.id } }, data: { isDefault: false } });
      await db.payoutMethod.update({ where: { id: row.id }, data: { isDefault: true } });
    }
  }
  return Response.json({ methods: await listMethods(ctx.shop.id) });
}

/** Remove a payout method. */
export async function DELETE(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const id = String(new URL(req.url).searchParams.get("id") ?? "").trim();
  const row = await db.payoutMethod.findFirst({ where: { id, shopId: ctx.shop.id } });
  if (!row) return jsonError("That payout method no longer exists.");
  await db.payoutMethod.delete({ where: { id: row.id } });
  if (row.isDefault) {
    const next = await db.payoutMethod.findFirst({ where: { shopId: ctx.shop.id }, orderBy: { createdAt: "asc" } });
    if (next) await db.payoutMethod.update({ where: { id: next.id }, data: { isDefault: true } });
  }
  return Response.json({ methods: await listMethods(ctx.shop.id) });
}
