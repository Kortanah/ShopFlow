import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const sheets = await db.sheet.findMany({
    where: { shopId: ctx.shop.id },
    include: { rows: { orderBy: { rowIndex: "asc" } } },
  });
  return Response.json({
    sheets: sheets.map((s) => ({
      id: s.id,
      name: s.name,
      columns: JSON.parse(s.columns),
      rows: s.rows.map((r) => JSON.parse(r.cells)),
    })),
  });
}

/** Append a row manually (used by the integrations page "add row" test). */
export async function POST(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  const sheetId = String(body?.sheetId ?? "");
  const values = Array.isArray(body?.values) ? body.values.map((v: unknown) => String(v)) : null;
  const sheet = await db.sheet.findFirst({ where: { id: sheetId, shopId: ctx.shop.id } });
  if (!sheet || !values) return jsonError("Sheet not found or values missing.");
  const last = await db.sheetRow.findFirst({ where: { sheetId }, orderBy: { rowIndex: "desc" } });
  await db.sheetRow.create({ data: { sheetId, rowIndex: (last?.rowIndex ?? -1) + 1, cells: JSON.stringify(values) } });
  return Response.json({ ok: true });
}
