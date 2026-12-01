/**
 * Temporarily clears (or restores) a shop's bannerUrl so the default
 * banner can be inspected. Usage: npx tsx scripts/banner-toggle.ts <slug> <null|restore>
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const [, , slug, action] = process.argv;
const RESTORE_URL = "https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1200&q=70";

async function main() {
  const shop = await prisma.shop.findUnique({ where: { slug: String(slug) }, select: { id: true, bannerUrl: true } });
  if (!shop) throw new Error("shop not found");
  const bannerUrl = action === "restore" ? RESTORE_URL : null;
  await prisma.shop.update({ where: { id: shop.id }, data: { bannerUrl } });
  console.log("bannerUrl =", bannerUrl, "(was:", shop.bannerUrl, ")");
}

main().finally(() => prisma.$disconnect());
