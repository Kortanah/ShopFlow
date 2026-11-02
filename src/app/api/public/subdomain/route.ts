import { db } from "@/lib/db";
import { jsonError } from "@/lib/auth";
import { slugifySubdomain, validateSubdomain } from "@/lib/channels";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Subdomain availability — used live during onboarding while the owner types.
 * The subdomain must be free: if the name is taken, the owner has to pick
 * another (we also suggest close alternatives).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const raw = url.searchParams.get("slug") ?? "";
  const slug = slugifySubdomain(raw);

  const validationError = validateSubdomain(slug);
  if (validationError) {
    return Response.json({ slug, available: false, reason: validationError, suggestions: [] });
  }

  const existing = await db.shop.findUnique({ where: { slug }, select: { id: true } });
  if (existing) {
    const base = slug.replace(/-?\d+$/, "");
    const candidates = [`${base}-shop`, `${base}-store`, `${base}-market`, `${base}2`];
    const taken = new Set([slug]);
    const suggestions: string[] = [];
    for (const c of candidates) {
      if (suggestions.length >= 3) break;
      if (validateSubdomain(c)) continue;
      const clash = await db.shop.findUnique({ where: { slug: c }, select: { id: true } });
      if (!clash && !taken.has(c)) {
        suggestions.push(c);
        taken.add(c);
      }
    }
    return Response.json({
      slug,
      available: false,
      reason: `"${slug}" is already taken — choose another name.`,
      suggestions,
    });
  }

  return Response.json({ slug, available: true, reason: null, suggestions: [] });
}
