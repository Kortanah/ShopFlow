import { db } from "@/lib/db";
import { jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Saved checkout profile, keyed by the customer's phone number. Returning
 * buyers get their address back so they don't retype it — they can confirm it
 * or enter a new one. Only name + address are returned (nothing sensitive).
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const phone = String(new URL(req.url).searchParams.get("phone") ?? "").trim();
  const digits = phone.replace(/[^0-9]/g, "");
  if (digits.length < 7) return Response.json({ profile: null });

  const shop = await db.shop.findFirst({ where: { slug }, select: { id: true, published: true } });
  if (!shop || !shop.published) return jsonError("Shop not found", 404);

  const customer = await db.customer.findFirst({
    where: { shopId: shop.id, phone: { in: [phone, digits] } },
    select: { name: true, address: true, orderCount: true },
  });
  if (!customer?.address) return Response.json({ profile: null });
  return Response.json({ profile: { name: customer.name, address: customer.address, orderCount: customer.orderCount } });
}
