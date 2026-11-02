import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const profile = await db.agentProfile.findUnique({ where: { shopId: ctx.shop.id } });
  return Response.json({ profile });
}

export async function PATCH(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");

  const data: Record<string, unknown> = {};
  if (typeof body.enabled === "boolean") data.enabled = body.enabled;
  if (body.tone !== undefined) data.tone = String(body.tone);
  if (body.greeting !== undefined) data.greeting = String(body.greeting);
  if (body.businessFacts !== undefined) data.businessFacts = String(body.businessFacts);
  if (body.handoffRules !== undefined) data.handoffRules = String(body.handoffRules);
  if (body.modelName !== undefined) data.modelName = String(body.modelName);
  if (body.faq !== undefined) {
    // normalize & store FAQ list
    let faq: { q: string; a: string }[] = [];
    try {
      const parsed = typeof body.faq === "string" ? JSON.parse(body.faq) : body.faq;
      if (Array.isArray(parsed)) {
        faq = parsed
          .map((f: { q?: unknown; a?: unknown }) => ({ q: String(f?.q ?? "").trim(), a: String(f?.a ?? "").trim() }))
          .filter((f: { q: string }) => f.q);
      }
    } catch { /* keep [] */ }
    data.faq = JSON.stringify(faq);
  }

  const profile = await db.agentProfile.upsert({
    where: { shopId: ctx.shop.id },
    create: { shopId: ctx.shop.id, ...data },
    update: data,
  });
  return Response.json({ profile });
}
