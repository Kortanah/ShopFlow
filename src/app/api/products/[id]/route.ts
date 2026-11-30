import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { getPlatformSettings } from "@/lib/platform-settings";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Normalize the incoming photo list and enforce the admin-configured limits. */
async function normalizeImages(raw: unknown): Promise<{ images?: string[]; error?: string }> {
  if (raw === undefined) return {};
  const list = Array.isArray(raw) ? raw : [];
  const platform = await getPlatformSettings();
  const images = list
    .map((v) => String(v ?? "").trim())
    .filter((v) => v.startsWith("http://") || v.startsWith("https://") || v.startsWith("/demo/") || v.startsWith("data:image/"));
  if (images.length > platform.maxImagesPerProduct) {
    return { error: `Too many photos — up to ${platform.maxImagesPerProduct} per product.` };
  }
  const oversize = images.filter((v) => v.startsWith("data:image/") && v.length * 0.75 > platform.maxImageKb * 1024);
  if (oversize.length) {
    return { error: `A photo is larger than ${platform.maxImageKb} KB — smaller photos keep the shop fast.` };
  }
  return { images };
}

export async function PATCH(req: Request, { params }: Params) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return jsonError("Invalid body.");

  const existing = await db.product.findFirst({ where: { id, shopId: ctx.shop.id } });
  if (!existing) return jsonError("Product not found.", 404);

  const { images, error } = await normalizeImages(body.images);
  if (error) return jsonError(error);

  const data: Record<string, unknown> = {};
  if (body.name !== undefined) data.name = String(body.name);
  if (body.description !== undefined) data.description = String(body.description);
  if (body.category !== undefined) data.category = String(body.category);
  if (images !== undefined) {
    data.images = JSON.stringify(images);
    data.imageUrl = images[0] ?? null; // cover stays in sync with the gallery
  } else if (body.imageUrl !== undefined) {
    data.imageUrl = String(body.imageUrl);
  }
  if (body.price !== undefined) data.price = Math.max(0, Number(body.price) || 0);
  if (body.stock !== undefined) data.stock = Math.max(0, Number(body.stock) || 0);
  if (typeof body.active === "boolean") data.active = body.active;

  const product = await db.product.update({ where: { id }, data });
  return Response.json({ product });
}

/** Delete = move the product to the shop's trash (restorable by an admin). */
export async function DELETE(_req: Request, { params }: Params) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const { id } = await params;
  const existing = await db.product.findFirst({ where: { id, shopId: ctx.shop.id } });
  if (!existing) return jsonError("Product not found.", 404);
  await db.product.delete({ where: { id } });
  return Response.json({ ok: true, trashed: true });
}
