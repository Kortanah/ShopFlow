import { db } from "@/lib/db";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Subdomain host resolution: given a host like `marigold-market.example.com`,
 * return the shop slug so the SPA can render that shop's mini store.
 * Wildcard DNS (*.your-domain) must point at the app for this to activate.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const host = (url.searchParams.get("host") ?? "").toLowerCase().trim();
  if (!host) return Response.json({ slug: null });

  // first label = candidate subdomain
  const parts = host.split(".").filter(Boolean);
  if (parts.length < 2) return Response.json({ slug: null });
  const candidate = parts[0];

  const shop = await db.shop.findUnique({
    where: { slug: candidate },
    select: { slug: true, published: true },
  });
  if (!shop || !shop.published) return Response.json({ slug: null });
  return Response.json({ slug: shop.slug });
}
