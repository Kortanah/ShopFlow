import { db } from "@/lib/db";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Public mini-shop data — only published shops are exposed. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const shop = await db.shop.findUnique({
    where: { slug },
    include: { products: { where: { active: true }, orderBy: { sortOrder: "asc" } } },
  });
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
      whatsappNumber: shop.whatsappEnabled && shop.whatsappStatus === "connected" ? shop.whatsappNumber : null,
      whatsappEnabled: shop.whatsappEnabled,
      telegramBotUsername: shop.telegramEnabled && shop.telegramStatus === "connected" ? shop.telegramBotUsername : null,
      telegramEnabled: shop.telegramEnabled,
      currency: shop.currency,
      accent: shop.accent,
    },
    products: shop.products.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      price: p.price,
      imageUrl: p.imageUrl,
      category: p.category,
      inStock: p.stock > 0,
    })),
  });
}
