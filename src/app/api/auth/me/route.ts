import { getSessionUser, getShopForUser } from "@/lib/auth";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return Response.json({ user: null, shop: null });
  const shop = await getShopForUser(user.id);
  return Response.json({
    user: { id: user.id, email: user.email, name: user.name, provider: user.provider },
    shop: shop
      ? {
          id: shop.id,
          name: shop.name,
          slug: shop.slug,
          tagline: shop.tagline,
          published: shop.published,
          whatsappStatus: shop.whatsappStatus,
          whatsappNumber: shop.whatsappNumber,
          onboardingDone: shop.onboardingDone,
          onboardingStep: shop.onboardingStep,
          currency: shop.currency,
          accent: shop.accent,
        }
      : null,
  });
}
