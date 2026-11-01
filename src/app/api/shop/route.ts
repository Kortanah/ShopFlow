import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const shop = await db.shop.findUnique({
    where: { id: ctx.shop.id },
    include: {
      products: { orderBy: { sortOrder: "asc" } },
      agentProfile: true,
      flows: true,
      sheets: { include: { rows: true } },
      members: { include: { user: { select: { name: true, email: true } } } },
    },
  });
  return Response.json({ shop });
}

export async function PATCH(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");

  const data: Record<string, unknown> = {};
  for (const key of ["name", "tagline", "about", "address", "hours", "accent", "currency"] as const) {
    if (body[key] !== undefined) data[key] = String(body[key]);
  }
  if (typeof body.published === "boolean") data.published = body.published;
  if (body.action === "connect_whatsapp") {
    if (!body.whatsappNumber || String(body.whatsappNumber).length < 6) return jsonError("Enter the WhatsApp Business number to connect.");
    data.whatsappNumber = String(body.whatsappNumber);
    data.whatsappStatus = "connected";
  }
  if (body.action === "disconnect_whatsapp") {
    data.whatsappStatus = "disconnected";
  }

  const shop = await db.shop.update({ where: { id: ctx.shop.id }, data, include: { products: { orderBy: { sortOrder: "asc" } } } });
  return Response.json({ shop });
}
