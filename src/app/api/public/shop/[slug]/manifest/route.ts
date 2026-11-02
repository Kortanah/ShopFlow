import { db } from "@/lib/db";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

const ACCENT_HEX: Record<string, string> = { marigold: "#f1a33c", canopy: "#0d5c3f", terracotta: "#a4603a" };

/**
 * Per-shop PWA webmanifest so each mini shop is installable ("download the shop").
 * Icons use the shop's uploaded logo when present, falling back to the ShopFlow mark.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const shop = await db.shop.findUnique({ where: { slug }, select: { name: true, slug: true, accent: true, logoUrl: true, published: true } });
  if (!shop || !shop.published) return Response.json({ error: "Shop not found" }, { status: 404 });

  const themeColor = ACCENT_HEX[shop.accent] ?? ACCENT_HEX.marigold;
  // Windows (Edge) and Android both prefer an explicit "any" + "maskable" pair.
  // The shop logo ships as purpose "any" AND "maskable" (it fills its square, so
  // a maskable variant is provided), with the ShopFlow mark as safe fallback.
  const icons = shop.logoUrl
    ? [
        { src: shop.logoUrl, sizes: "192x192", type: "image/png", purpose: "any" },
        { src: shop.logoUrl, sizes: "512x512", type: "image/png", purpose: "any" },
        { src: shop.logoUrl, sizes: "512x512", type: "image/png", purpose: "maskable" },
        { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ]
    : [
        { src: "/demo/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/demo/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ];

  const manifest = {
    id: `/#/s/${shop.slug}`,
    name: `${shop.name} — mini shop`,
    short_name: shop.name.slice(0, 12),
    description: `Order from ${shop.name} — the mini shop, now on your home screen.`,
    start_url: `/#/s/${shop.slug}?source=pwa`,
    scope: "/",
    display: "standalone",
    background_color: "#faf6ec",
    theme_color: themeColor,
    lang: "en",
    dir: "ltr",
    categories: ["shopping", "food", "business"],
    icons,
    // Windows (Edge/Chrome) and Android show these in the install dialog
    screenshots: [
      { src: "/screenshots/mini-shop-mobile.png", sizes: "390x844", type: "image/png", form_factor: "narrow", label: `${shop.name} on mobile` },
      { src: "/screenshots/mini-shop-desktop.png", sizes: "1280x720", type: "image/png", form_factor: "wide", label: `${shop.name} in the browser` },
    ],
  };

  return new Response(JSON.stringify(manifest), {
    headers: {
      "content-type": "application/manifest+json",
      "cache-control": "no-store",
    },
  });
}
