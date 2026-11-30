import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Where the shop wants withdrawal money sent — saved here, snapshotted onto every withdrawal request. */
export async function PUT(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  const details = {
    bankName: String(body?.bankName ?? "").trim().slice(0, 120),
    accountNumber: String(body?.accountNumber ?? "").trim().slice(0, 60),
    accountName: String(body?.accountName ?? "").trim().slice(0, 120),
    mobileMoney: String(body?.mobileMoney ?? "").trim().slice(0, 120),
    note: String(body?.note ?? "").trim().slice(0, 300),
  };
  if (details.accountNumber.length < 4 && details.mobileMoney.length < 6) {
    return jsonError("Add a bank account or mobile money number.");
  }
  await db.shop.update({ where: { id: ctx.shop.id }, data: { payoutDetails: JSON.stringify(details) } });
  return Response.json({ ok: true, payoutDetails: details });
}

export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const shop = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { payoutDetails: true } });
  return Response.json({ payoutDetails: shop?.payoutDetails ? JSON.parse(shop.payoutDetails) : null });
}
