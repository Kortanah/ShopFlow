import { getSessionUser, getShopForUser } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return Response.json({ user: null, shop: null });
  const shop = await getShopForUser(user.id);
  return Response.json({
    user: { id: user.id, email: user.email, name: user.name, provider: user.provider, role: user.role },
    shop: shop
      ? {
          id: shop.id,
          name: shop.name,
          slug: shop.slug,
          tagline: shop.tagline,
          logoUrl: shop.logoUrl,
          published: shop.published,
          whatsappStatus: shop.whatsappStatus,
          whatsappNumber: shop.whatsappNumber,
          telegramStatus: shop.telegramStatus,
          telegramBotUsername: shop.telegramBotUsername,
          onboardingDone: shop.onboardingDone,
          onboardingStep: shop.onboardingStep,
          currency: shop.currency,
          country: shop.country,
          accent: shop.accent,
        }
      : null,
  });
}
