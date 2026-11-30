import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { getPlatformSettings } from "@/lib/platform-settings";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Normalize + validate the product photo list. images[0] doubles as the cover
 * (imageUrl) so every existing view keeps working. Count and size limits come
 * from the admin-configured platform settings (cost control).
 */
async function normalizeImages(body: Record<string, unknown>): Promise<string[] | string> {
  const platform = await getPlatformSettings();
  const list = Array.isArray(body.images) ? body.images : body.images !== undefined ? [body.images] : undefined;
  if (list === undefined) return undefined as unknown as string;
  const images = list
    .map((v) => String(v ?? "").trim())
    .filter((v) => v.startsWith("http://") || v.startsWith("https://") || v.startsWith("/demo/") || v.startsWith("data:image/"));
  if (images.length > platform.maxImagesPerProduct) {
    return `Too many photos — up to ${platform.maxImagesPerProduct} per product.`;
  }
  const oversize = images.filter((v) => v.startsWith("data:image/") && v.length * 0.75 > platform.maxImageKb * 1024);
  if (oversize.length) {
    return `A photo is larger than ${platform.maxImageKb} KB — smaller photos keep the shop fast.`;
  }
  return images;
}

export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const products = await db.product.findMany({ where: { shopId: ctx.shop.id }, orderBy: { sortOrder: "asc" } });
  return Response.json({ products });
}

export async function POST(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const name = String(body?.name ?? "").trim();
  if (!name) return jsonError("Product name is required.");

  const images = await normalizeImages(body ?? {});
  if (typeof images === "string") return jsonError(images);

  const count = await db.product.count({ where: { shopId: ctx.shop.id } });
  const cover = images?.[0] ?? (body?.imageUrl ? String(body.imageUrl) : null);
  const product = await db.product.create({
    data: {
      shopId: ctx.shop.id,
      name,
      price: Math.max(0, Number(body?.price ?? 0) || 0),
      description: body?.description ? String(body.description) : null,
      imageUrl: cover,
      images: JSON.stringify(images ?? []),
      category: body?.category ? String(body.category) : null,
      stock: Math.max(0, Number(body?.stock ?? 20) || 0),
      sortOrder: count,
    },
  });
  return Response.json({ product });
}
