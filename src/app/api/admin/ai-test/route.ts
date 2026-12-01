import { requireAdmin, jsonError } from "@/lib/auth";
import { getAiSettings } from "@/lib/agent";
import { decryptSecret } from "@/lib/crypto";
import { db } from "@/lib/db";
import { callCustomLLM, presetById, type HistoryMessage, type Wire } from "@/lib/ai-providers";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Real AI connectivity test. Like "fetch available models", it tests THE
 * CONFIGURATION ON SCREEN: the request's fields win, the saved settings fill
 * the gaps, and the API key comes from the form or — when the saved provider
 * matches — from the encrypted vault. Same pipeline the agent uses.
 */
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const body = await req.json().catch(() => ({}));
  const prompt = String(body?.prompt ?? "Reply with exactly: ShopFlow AI connection works.").slice(0, 500);

  const saved = await getAiSettings();
  const provider = String(body?.provider ?? saved.provider ?? "zai").trim() || "zai";
  const preset = presetById(provider);
  const sameProvider = saved.provider === provider;
  const model = String(body?.model ?? (sameProvider ? saved.model : "") ?? "").trim() || preset.models[0] || "";
  const started = Date.now();

  try {
    if (preset.id !== provider) {
      return Response.json({ ok: false, provider, model, error: "Unknown AI provider." }, { status: 502 });
    }

    const wireRaw = String(body?.wire ?? "").trim();
    const wire = (["openai", "anthropic", "gemini"].includes(wireRaw) ? wireRaw : sameProvider && saved.wire ? saved.wire : preset.wire) as Wire;
    const baseUrl = String(body?.baseUrl ?? (sameProvider ? saved.baseUrl : "") ?? "").trim() || preset.baseUrl || "";
    if (!baseUrl) {
      return Response.json({ ok: false, provider, model, error: "Enter the base URL of your AI server (e.g. http://localhost:11434/v1)." }, { status: 502 });
    }
    if (!model) {
      return Response.json({ ok: false, provider, model, error: "Enter the model name your server expects (e.g. gpt-4o-mini, llama3.2)." }, { status: 502 });
    }

    let apiKey = String(body?.apiKey ?? "").trim();
    if (!apiKey && sameProvider) {
      // fall back to the stored (encrypted) key for this provider
      const row = await db.systemSetting.findUnique({ where: { key: "ai" } });
      apiKey = (await decryptSecret(row ? ((JSON.parse(row.value) as { apiKey?: string | null }).apiKey ?? null) : null)) ?? "";
    }
    if (!apiKey && !preset.keyOptional) {
      return Response.json({ ok: false, provider, model, error: `Paste the API key from ${preset.label} — it's stored encrypted and never shown again.` }, { status: 502 });
    }

    const result = await callCustomLLM({
      wire,
      baseUrl,
      apiKey: apiKey || "",
      model,
      system: "You are a connectivity probe for the ShopFlow platform. Answer briefly.",
      history: [{ role: "user", content: prompt } as HistoryMessage],
    });
    if (!result.ok) return Response.json({ ok: false, provider, model, error: result.error }, { status: 502 });
    return Response.json({ ok: true, provider, model, ms: Date.now() - started, reply: result.content });
  } catch (err) {
    return Response.json(
      { ok: false, provider, model, error: err instanceof Error ? err.message : "AI call failed" },
      { status: 502 }
    );
  }
}
