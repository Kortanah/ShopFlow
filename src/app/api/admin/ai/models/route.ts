import { requireAdmin, jsonError } from "@/lib/auth";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { listProviderModels, presetById, type Wire } from "@/lib/ai-providers";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Live model discovery for the admin AI tab: ask the provider which models its
 * API key can use. The key may be supplied fresh in the request body, or — when
 * omitted — the already-stored key for that provider is used from the vault.
 */
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");

  const provider = String(body.provider ?? "").trim();
  const preset = presetById(provider);
  if (preset.id !== provider) return jsonError("Unknown provider — pick one from the list.");

  let apiKey = String(body.apiKey ?? "").trim();
  if (!apiKey) {
    // Fall back to the stored (encrypted) key for this provider, if any.
    const row = await db.systemSetting.findUnique({ where: { key: "ai" } });
    const stored = row ? (JSON.parse(row.value) as Record<string, unknown>) : {};
    const storedProvider = String(stored.provider ?? "");
    if (storedProvider === provider) {
      apiKey = (await decryptSecret(typeof stored.apiKey === "string" ? stored.apiKey : null)) ?? "";
    }
  }

  const result = await listProviderModels({
    provider,
    wire: (body.wire as Wire | undefined) ?? preset.wire,
    baseUrl: typeof body.baseUrl === "string" ? body.baseUrl : preset.baseUrl,
    apiKey: apiKey || undefined,
  });
  if (!result.ok) return Response.json({ ok: false, error: result.error }, { status: 502 });
  return Response.json({ ok: true, models: result.models });
}
