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
  const provider = String(body?.provider ?? saved.provider ?? "built-in").trim() || "built-in";
  const model = String(body?.model ?? (saved.provider === provider ? saved.model : "") ?? "").trim();
  const started = Date.now();

  try {
    if (provider === "built-in") {
      try {
        const { default: ZAI } = await import("z-ai-web-dev-sdk");
        const zai = await ZAI.create();
        const completion = await zai.chat.completions.create({
          model: model || (saved.provider === "built-in" ? saved.model : "glm-4.6"),
          messages: [
            { role: "assistant", content: "You are a connectivity probe for the ShopFlow platform. Answer briefly." },
            { role: "user", content: prompt },
          ],
          thinking: { type: "disabled" },
        });
        const reply = completion.choices[0]?.message?.content ?? "";
        return Response.json({ ok: true, provider: "built-in", model: model || saved.model, ms: Date.now() - started, reply });
      } catch (e) {
        const raw = e instanceof Error ? e.message : String(e);
        const friendly = /config|fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|network/i.test(raw)
          ? "The built-in ShopFlow runtime isn't available on this server — pick a provider below and save your own keys instead."
          : raw;
        return Response.json({ ok: false, provider: "built-in", model, error: friendly }, { status: 502 });
      }
    }

    // ── custom provider: request fields first, then the saved config, then the preset ──
    const preset = presetById(provider);
    if (preset.id !== provider) return Response.json({ ok: false, provider, model, error: "Unknown AI provider." }, { status: 502 });
    const sameProvider = saved.provider === provider;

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
