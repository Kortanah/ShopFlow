import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";
import { FALLBACK_AI_SETTINGS } from "@/lib/agent";
import { encryptSecret, decryptSecret, maskSecret, vaultStatus } from "@/lib/crypto";
import { presetById, type Wire } from "@/lib/ai-providers";
import { getPlatformSettings, savePlatformSettings } from "@/lib/platform-settings";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Platform settings — AI model configuration + Meta app (WhatsApp Embedded Signup). */
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const [aiRow, metaRow, vault] = await Promise.all([
    db.systemSetting.findUnique({ where: { key: "ai" } }),
    db.systemSetting.findUnique({ where: { key: "meta" } }),
    vaultStatus(),
  ]);
  const meta = metaRow ? (JSON.parse(metaRow.value) as { appId?: string; appSecret?: string; configId?: string }) : {};
  // vault: the stored app secret is ciphertext — decrypt before masking so the mask matches the real secret
  const plainSecret = (await decryptSecret(meta.appSecret ?? null)) || process.env.META_APP_SECRET || "";
  // AI config — never return the API key itself, only whether it's set + a mask
  const aiRaw = aiRow ? (JSON.parse(aiRow.value) as Record<string, unknown>) : {};
  const aiKeyEnc = typeof aiRaw.apiKey === "string" ? aiRaw.apiKey : null;
  const aiKeyPlain = await decryptSecret(aiKeyEnc);
  const ai = {
    provider: typeof aiRaw.provider === "string" ? aiRaw.provider : "built-in",
    wire: typeof aiRaw.wire === "string" ? aiRaw.wire : null,
    baseUrl: typeof aiRaw.baseUrl === "string" ? aiRaw.baseUrl : "",
    model: typeof aiRaw.model === "string" ? aiRaw.model : typeof aiRaw.defaultModel === "string" ? aiRaw.defaultModel : FALLBACK_AI_SETTINGS.model,
    allowedModels: Array.isArray(aiRaw.allowedModels) ? (aiRaw.allowedModels as string[]) : FALLBACK_AI_SETTINGS.allowedModels,
    apiKeySet: Boolean(aiKeyPlain),
    apiKeyMask: aiKeyPlain ? maskSecret(aiKeyPlain) : null,
  };
  const platform = await getPlatformSettings();
  return Response.json({
    platform,
    ai,
    meta: {
      appId: meta.appId ?? "",
      configId: meta.configId ?? "",
      secretSet: Boolean(meta.appSecret || process.env.META_APP_SECRET),
      secretMask: plainSecret ? maskSecret(plainSecret) : "••••",
      ready: Boolean((meta.appId || process.env.META_APP_ID) && (meta.appSecret || process.env.META_APP_SECRET) && (meta.configId || process.env.META_CONFIG_ID)),
    },
    vault,
  });
}

/** Save platform settings: AI models, and/or the Meta app credentials for Embedded Signup. */
export async function PUT(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");

  // ── AI provider configuration ──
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
  }

  // ── Legacy inline AI shape (defaultModel/allowedModels at top level) ──
  if (body.defaultModel !== undefined && body.ai === undefined) {
    const defaultModel = String(body.defaultModel ?? "").trim();
    const allowedModels = Array.isArray(body.allowedModels)
      ? body.allowedModels.map((m: unknown) => String(m).trim()).filter(Boolean)
      : [];
    if (!defaultModel) return jsonError("Pick a default model.");
    if (!allowedModels.includes(defaultModel)) return jsonError("The default model must be in the allowed list.");
    if (allowedModels.length < 1) return jsonError("Keep at least one allowed model.");
    const value = JSON.stringify({ defaultModel, allowedModels });
    await db.systemSetting.upsert({ where: { key: "ai" }, create: { key: "ai", value }, update: { value } });
  }

  // ── Meta app (Embedded Signup) ──
  let metaSaved: unknown = null;
  if (body.meta !== undefined) {
    const appId = String(body.meta.appId ?? "").trim();
    const configId = String(body.meta.configId ?? "").trim();
    const appSecret = String(body.meta.appSecret ?? "").trim();
    if (!/^\d{5,25}$/.test(appId)) return jsonError("The Meta App ID is the numeric id from App settings → Basic (e.g. 123456789012345).");
    if (!/^\d{3,25}$/.test(configId)) return jsonError("The config ID is the numeric id of your Facebook Login for Business configuration.");
    if (appSecret && appSecret.length < 16) return jsonError("That App secret looks too short — copy it fully from App settings → Basic.");

    const current = await db.systemSetting.findUnique({ where: { key: "meta" } });
    const prev = current ? (JSON.parse(current.value) as { appId?: string; appSecret?: string; configId?: string }) : {};
    const envSecret = process.env.META_APP_SECRET?.trim() || "";
    // prev.appSecret is stored encrypted — decrypt before treating it as the plaintext fallback
    const prevSecret = await decryptSecret(prev.appSecret ?? null);
    const secret = appSecret || prevSecret || envSecret;
    if (!secret) return jsonError("Paste the App secret from App settings → Basic (it's stored server-side only).");
    const value = JSON.stringify({ appId, appSecret: await encryptSecret(secret), configId }); // vault: AES-256-GCM at rest
    await db.systemSetting.upsert({ where: { key: "meta" }, create: { key: "meta", value }, update: { value } });
    metaSaved = { appId, configId, secretSet: true, secretMask: maskSecret(secret), ready: true };
  }

  // ── Platform configuration (image limits, inventory, in-app orders) ──
  if (body.platform !== undefined) {
    const p = body.platform as Record<string, unknown>;
    const patch: Record<string, unknown> = {};
    if (p.maxImagesPerProduct !== undefined) patch.maxImagesPerProduct = Number(p.maxImagesPerProduct);
    if (p.maxImageKb !== undefined) patch.maxImageKb = Number(p.maxImageKb);
    if (p.lowStockThreshold !== undefined) patch.lowStockThreshold = Number(p.lowStockThreshold);
    if (typeof p.siteOrdersEnabled === "boolean") patch.siteOrdersEnabled = p.siteOrdersEnabled;
    const saved = await savePlatformSettings(patch);
    return Response.json({ ok: true, platform: saved });
  }

  return Response.json({ ok: true, ...(metaSaved ? { meta: metaSaved } : {}), platform: await getPlatformSettings() });
}
