import { db } from "@/lib/db";
import { getPlatformSettings } from "@/lib/platform-settings";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

function parseImages(raw: string | null | undefined): string[] {
  try {
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Public mini-shop data — only published shops are exposed. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [shop, platform] = await Promise.all([
    db.shop.findUnique({
      where: { slug },
      include: { products: { where: { active: true, deletedAt: null }, orderBy: { sortOrder: "asc" } } },
    }),
    getPlatformSettings(),
  ]);
  if (!shop || !shop.published) {
    return Response.json({ error: "Shop not found" }, { status: 404 });
  }
  return Response.json({
    shop: {
      name: shop.name,
      slug: shop.slug,
      tagline: shop.tagline,
      about: shop.about,
      address: shop.address,
      hours: shop.hours,
      logoUrl: shop.logoUrl,
      bannerUrl: shop.bannerUrl,
      country: shop.country,
      whatsappNumber: shop.whatsappEnabled && shop.whatsappStatus === "connected" ? shop.whatsappNumber : null,
      whatsappEnabled: shop.whatsappEnabled,
      telegramBotUsername: shop.telegramEnabled && shop.telegramStatus === "connected" ? shop.telegramBotUsername : null,
      telegramEnabled: shop.telegramEnabled,
      currency: shop.currency,
      accent: shop.accent,
    },
    products: shop.products.map((p) => {
      const images = parseImages(p.images);
      if (p.imageUrl && !images.includes(p.imageUrl)) images.unshift(p.imageUrl);
      return {
        id: p.id,
        name: p.name,
        description: p.description,
        price: p.price,
        imageUrl: images[0] ?? p.imageUrl,
        images: images.slice(0, platform.maxImagesPerProduct),
        category: p.category,
        inStock: p.stock > 0,
      };
    }),
    // the mini shop honors the admin switch for in-app ordering
    siteOrdersEnabled: platform.siteOrdersEnabled,
  });
}
