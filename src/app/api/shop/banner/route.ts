import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

const MAX_BYTES = 500_000; // 500 KB after client-side downscale
const ALLOWED = new Set(["image/png", "image/jpeg", "image/webp"]);

/**
 * Shop header banner upload — the wide cover image behind the shop name on the
 * mini shop (Facebook/LinkedIn-style page header). Same pipeline as the logo:
 * the client downsizes and posts a data URL, we persist under /public/uploads.
 */
export async function POST(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);

  const body = await req.json().catch(() => null);
  const dataUrl = String(body?.dataUrl ?? "");
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([\s\S]+)$/.exec(dataUrl);
  if (!match) return jsonError("Upload a PNG, JPG or WebP image.");
  const mime = match[1];
  if (!ALLOWED.has(mime)) return jsonError("Unsupported image type.");
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length > MAX_BYTES) return jsonError("Image is too large — keep it under 500 KB.");
  if (bytes.length < 100) return jsonError("That file doesn't look like an image.");

  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const dir = path.join(process.cwd(), "public", "uploads");
  await mkdir(dir, { recursive: true });

  // remove the previous banner file if it lives in /uploads
  const previous = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { bannerUrl: true } });
  if (previous?.bannerUrl?.startsWith("/uploads/")) {
    await unlink(path.join(process.cwd(), "public", previous.bannerUrl.split("?")[0])).catch(() => {});
  }

  const filename = `banner-${ctx.shop.id.slice(-8)}-${randomUUID().slice(0, 6)}.${ext}`;
  await writeFile(path.join(dir, filename), bytes);
  const bannerUrl = `/uploads/${filename}?v=${Date.now()}`;

  const shop = await db.shop.update({ where: { id: ctx.shop.id }, data: { bannerUrl }, select: { bannerUrl: true } });
  return Response.json({ ok: true, bannerUrl: shop.bannerUrl });
}

/** Remove the shop banner. */
export async function DELETE() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const previous = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { bannerUrl: true } });
  if (previous?.bannerUrl?.startsWith("/uploads/")) {
    await unlink(path.join(process.cwd(), "public", previous.bannerUrl.split("?")[0])).catch(() => {});
  }
  const shop = await db.shop.update({ where: { id: ctx.shop.id }, data: { bannerUrl: null }, select: { bannerUrl: true } });
  return Response.json({ ok: true, bannerUrl: shop.bannerUrl });
}
