import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";
import { FALLBACK_AI_SETTINGS } from "@/lib/agent";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Platform settings — currently the AI model configuration. */
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const row = await db.systemSetting.findUnique({ where: { key: "ai" } });
  return Response.json({ ai: row ? JSON.parse(row.value) : FALLBACK_AI_SETTINGS });
}

/** Save AI settings: the default model + the models shop owners may choose from. */
export async function PUT(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const body = await req.json().catch(() => null);

  const defaultModel = String(body?.defaultModel ?? "").trim();
  const allowedModels = Array.isArray(body?.allowedModels)
    ? body.allowedModels.map((m: unknown) => String(m).trim()).filter(Boolean)
    : [];

  if (!defaultModel) return jsonError("Pick a default model.");
  if (!allowedModels.includes(defaultModel)) return jsonError("The default model must be in the allowed list.");
  if (allowedModels.length < 1) return jsonError("Keep at least one allowed model.");

  const value = JSON.stringify({ defaultModel, allowedModels });
  await db.systemSetting.upsert({
    where: { key: "ai" },
    create: { key: "ai", value },
    update: { value },
  });
  return Response.json({ ok: true, ai: { defaultModel, allowedModels } });
}
