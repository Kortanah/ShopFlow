#!/usr/bin/env python3
"""Batch 8: (1) remove built-in AI runtime → Z.ai becomes a normal preset; (2) fetch-models
inline with the model input; (3) 'Custom provider' label; (4) filters on admin tables."""
import sys

FAILS = []

def rep(path, old, new, count=1):
    with open(path) as fh:
        s = fh.read()
    n = s.count(old)
    if n != count:
        FAILS.append(f"{path}: anchor found {n}x (expected {count}): {old[:80]!r}")
        return
    s = s.replace(old, new)
    with open(path, "w") as fh:
        fh.write(s)
    print(f"ok  {path}: {old.strip().splitlines()[0][:60]!r}")

# ── 1. ai-providers.ts ───────────────────────────────────────────────────────
P = "src/lib/ai-providers.ts"
rep(P, """ *  - gemini    POST {base}/models/{model}:generateContent (Google Gemini)
 *
 * "Custom" providers are the user's own server (local machine or VPS) — pick a
 * wire format, give the base URL and API key, done.
 */""",
""" *  - gemini    POST {base}/models/{model}:generateContent (Google Gemini)
 *
 * Every provider is the same shape: preset base URL + model list, paste an API
 * key. "Custom" is the user's own server (local machine or VPS) — pick a wire
 * format, give the base URL and API key, done.
 */""")

rep(P, """  /** null = the built-in ShopFlow runtime (no external provider). */
  wire: Wire | null;""",
"""  wire: Wire;""")

rep(P, """export const AI_PRESETS: ProviderPreset[] = [
  {
    id: "built-in",
    label: "Built-in (ShopFlow runtime)",
    wire: null,
    baseUrl: "",
    models: ["glm-4.6", "glm-4.5", "glm-4.5-air", "glm-4.5-flash"],
    keyHint: "No key needed — the platform runtime handles it.",
  },""",
"""export const AI_PRESETS: ProviderPreset[] = [
  {
    id: "zai",
    label: "Z.ai (GLM)",
    wire: "openai",
    baseUrl: "https://api.z.ai/api/paas/v4",
    models: ["glm-4.6", "glm-4.5", "glm-4.5-air", "glm-4.5-flash"],
    keyHint: "z.ai model console → API keys",
  },""")

rep(P, '    label: "Custom provider (my own server)",', '    label: "Custom provider",')

rep(P, """ *  - gemini:    GET {base}/models            → models[].name ("models/x" → "x")
 * The "built-in" runtime has no external catalog — its static preset list is
 * the source of truth, returned as-is.
 */""",
""" *  - gemini:    GET {base}/models            → models[].name ("models/x" → "x")
 */""")

rep(P, """  const preset = AI_PRESETS.find((p) => p.id === opts.provider);
  if (opts.provider === "built-in" || !preset || preset.wire === null) {
    return { ok: true, models: preset?.models ?? AI_PRESETS[0].models };
  }
  const wire = (opts.wire ?? preset.wire) as Wire;""",
"""  const preset = AI_PRESETS.find((p) => p.id === opts.provider);
  if (!preset) return { ok: false, error: "Unknown provider — pick one from the list." };
  const wire = (opts.wire ?? preset.wire) as Wire;""")

# ── 2. agent.ts ──────────────────────────────────────────────────────────────
P = "src/lib/agent.ts"
rep(P, """ * Platform AI configuration. provider "built-in" uses the ShopFlow runtime;
 * anything else routes through the provider system (see lib/ai-providers):
 * pick a well-known provider or a custom server, wire format, base URL + key.
 */""",
""" * Platform AI configuration — every provider (including Z.ai) routes through
 * the provider system (see lib/ai-providers): preset or custom server, wire
 * format, base URL + key.
 */""")

rep(P, """export const FALLBACK_AI_SETTINGS: AiSettings = {
  provider: "built-in",
  wire: null,
  baseUrl: "",
  model: "glm-4.6",
  allowedModels: ["glm-4.6", "glm-4.5", "glm-4.5-air", "glm-4.5-flash", "glm-4-32b-0414-128k"],
};""",
"""export const FALLBACK_AI_SETTINGS: AiSettings = {
  provider: "zai",
  wire: "openai",
  baseUrl: "https://api.z.ai/api/paas/v4",
  model: "glm-4.6",
  allowedModels: ["glm-4.6", "glm-4.5", "glm-4.5-air", "glm-4.5-flash"],
};""")

rep(P, """  try {
    const parsed = JSON.parse(row.value) as Partial<AiSettings> & { defaultModel?: string };
    if (parsed.provider && parsed.provider !== "built-in") {
      const preset = presetById(parsed.provider);
      return {
        provider: parsed.provider,
        wire: (parsed.wire ?? preset.wire) as Wire | null,
        baseUrl: (parsed.baseUrl ?? preset.baseUrl).trim(),
        model: (parsed.model ?? parsed.defaultModel ?? preset.models[0] ?? "").trim(),
        allowedModels: Array.isArray(parsed.allowedModels) && parsed.allowedModels.length ? parsed.allowedModels : preset.models,
      };
    }
    return {
      provider: "built-in",
      wire: null,
      baseUrl: "",
      model: parsed.model ?? parsed.defaultModel ?? FALLBACK_AI_SETTINGS.model,
      allowedModels: Array.isArray(parsed.allowedModels) && parsed.allowedModels.length
        ? parsed.allowedModels
        : FALLBACK_AI_SETTINGS.allowedModels,
    };
  } catch {
    return FALLBACK_AI_SETTINGS;
  }
}""",
"""  try {
    const parsed = JSON.parse(row.value) as Partial<AiSettings> & { defaultModel?: string };
    // rows saved before the dedicated runtime was removed carry provider "built-in" — map them to the Z.ai preset
    const provider = parsed.provider && parsed.provider !== "built-in" ? parsed.provider : "zai";
    const preset = presetById(provider);
    if (preset.id !== provider) return FALLBACK_AI_SETTINGS;
    return {
      provider,
      wire: (parsed.wire ?? preset.wire) as Wire | null,
      baseUrl: (parsed.baseUrl ?? preset.baseUrl).trim(),
      model: (parsed.model ?? parsed.defaultModel ?? preset.models[0] ?? "").trim(),
      allowedModels: Array.isArray(parsed.allowedModels) && parsed.allowedModels.length ? parsed.allowedModels : preset.models,
    };
  } catch {
    return FALLBACK_AI_SETTINGS;
  }
}""")

rep(P, """/** The shop's configured model — owners may only override within the built-in allow-list. */
async function resolveModel(profileModel: string | null | undefined, settings: AiSettings) {
  if (settings.provider !== "built-in") return settings.model;
  const wanted = (profileModel ?? "").trim();
  if (wanted && settings.allowedModels.includes(wanted)) return wanted;
  return settings.model;
}""",
"""/** The shop's configured model — owners may override within the provider's allow-list. */
async function resolveModel(profileModel: string | null | undefined, settings: AiSettings) {
  const wanted = (profileModel ?? "").trim();
  if (wanted && settings.allowedModels.includes(wanted)) return wanted;
  return settings.model;
}""")

rep(P, """async function callLLM(model: string, messages: ChatMessage[], settings: AiSettings): Promise<string> {
  if (settings.provider === "built-in") {
    const { default: ZAI } = await import("z-ai-web-dev-sdk");
    const zai = await ZAI.create();
    const completion = await zai.chat.completions.create({
      model: model as never,
      messages,
      thinking: { type: "disabled" },
    });
    return completion.choices[0]?.message?.content ?? "";
  }

  // External provider — the first message in `messages` carries the system prompt.
  const [systemMsg, ...history] = messages;""",
"""async function callLLM(model: string, messages: ChatMessage[], settings: AiSettings): Promise<string> {
  // Every provider — the first message in `messages` carries the system prompt.
  const [systemMsg, ...history] = messages;""")

# ── 3. settings route ────────────────────────────────────────────────────────
P = "src/app/api/admin/settings/route.ts"
rep(P, '    provider: typeof aiRaw.provider === "string" ? aiRaw.provider : "built-in",',
      '    provider: aiRaw.provider === "built-in" ? "zai" : typeof aiRaw.provider === "string" ? aiRaw.provider : "zai",')

rep(P, """  // ── AI provider configuration ──
  if (body.ai !== undefined) {
    const a = body.ai as Record<string, unknown>;
    const provider = String(a.provider ?? "built-in").trim();
    const preset = presetById(provider);
    if (preset.id !== provider) return jsonError("Unknown AI provider — pick one from the list.");

    let value: Record<string, unknown>;
    if (provider === "built-in") {
      const model = String(a.model ?? a.defaultModel ?? "").trim();
      const allowedModels = Array.isArray(a.allowedModels)
        ? (a.allowedModels as unknown[]).map((m) => String(m).trim()).filter(Boolean)
        : [];
      if (!model) return jsonError("Pick a default model.");
      if (!allowedModels.includes(model)) return jsonError("The default model must be in the allowed list.");
      value = { provider: "built-in", model, allowedModels };
    } else {
      const wire = String(a.wire ?? preset.wire ?? "openai").trim() as Wire;
      if (!["openai", "anthropic", "gemini"].includes(wire)) return jsonError("Wire format must be openai, anthropic or gemini.");
      const baseUrl = String(a.baseUrl ?? preset.baseUrl ?? "").trim();
      try {
        const u = new URL(baseUrl);
        if (!/^https?:$/.test(u.protocol)) throw new Error("protocol");
      } catch {
        return jsonError("The base URL must be a valid http(s) URL, e.g. https://api.openai.com/v1 or http://localhost:11434/v1.");
      }
      const model = String(a.model ?? preset.models[0] ?? "").trim();
      if (!model) return jsonError("Enter the model name your provider expects, e.g. gpt-4o-mini or llama3.2.");
      const apiKeyIn = String(a.apiKey ?? "").trim();
      const current = await db.systemSetting.findUnique({ where: { key: "ai" } });
      const prevKeyEnc = current ? ((JSON.parse(current.value) as { apiKey?: string | null }).apiKey ?? null) : null;
      const prevKey = await decryptSecret(prevKeyEnc);
      const needsKey = !preset.keyOptional;
      const key = apiKeyIn || prevKey || "";
      if (needsKey && !key) return jsonError("Paste the API key from your provider — it's stored encrypted and never shown again.");
      value = { provider, wire, baseUrl, model, apiKey: key ? await encryptSecret(key) : null, allowedModels: preset.models };
    }
    await db.systemSetting.upsert({ where: { key: "ai" }, create: { key: "ai", value: JSON.stringify(value) }, update: { value: JSON.stringify(value) } });
  }""",
"""  // ── AI provider configuration ──
  if (body.ai !== undefined) {
    const a = body.ai as Record<string, unknown>;
    const provider = String(a.provider ?? "").trim();
    const preset = presetById(provider);
    if (!provider || preset.id !== provider) return jsonError("Unknown AI provider — pick one from the list.");
    const wire = String(a.wire ?? preset.wire ?? "openai").trim() as Wire;
    if (!["openai", "anthropic", "gemini"].includes(wire)) return jsonError("Wire format must be openai, anthropic or gemini.");
    const baseUrl = String(a.baseUrl ?? preset.baseUrl ?? "").trim();
    try {
      const u = new URL(baseUrl);
      if (!/^https?:$/.test(u.protocol)) throw new Error("protocol");
    } catch {
      return jsonError("The base URL must be a valid http(s) URL, e.g. https://api.openai.com/v1 or http://localhost:11434/v1.");
    }
    const model = String(a.model ?? preset.models[0] ?? "").trim();
    if (!model) return jsonError("Enter the model name your provider expects, e.g. gpt-4o-mini or llama3.2.");
    const apiKeyIn = String(a.apiKey ?? "").trim();
    const current = await db.systemSetting.findUnique({ where: { key: "ai" } });
    const prev = current ? (JSON.parse(current.value) as { apiKey?: string | null; provider?: string }) : {};
    // the stored key is reused only when re-saving the SAME provider — switching providers starts fresh
    const prevKey = prev.provider === provider ? await decryptSecret(prev.apiKey ?? null) : "";
    const needsKey = !preset.keyOptional;
    const key = apiKeyIn || prevKey || "";
    if (needsKey && !key) return jsonError("Paste the API key from your provider — it's stored encrypted and never shown again.");
    const value = { provider, wire, baseUrl, model, apiKey: key ? await encryptSecret(key) : null, allowedModels: preset.models };
    await db.systemSetting.upsert({ where: { key: "ai" }, create: { key: "ai", value: JSON.stringify(value) }, update: { value: JSON.stringify(value) } });
  }""")

if FAILS:
    print("\nFAILED anchors:")
    for f in FAILS:
        print(" -", f)
    sys.exit(1)
print("part 1 done")
