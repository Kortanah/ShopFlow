import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";
import { FALLBACK_AI_SETTINGS } from "@/lib/agent";
import { encryptSecret, decryptSecret, maskSecret, vaultStatus } from "@/lib/crypto";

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
  return Response.json({
    ai: aiRow ? JSON.parse(aiRow.value) : FALLBACK_AI_SETTINGS,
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

  // ── AI model configuration ──
  if (body.defaultModel !== undefined || body.allowedModels !== undefined) {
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

  return Response.json({ ok: true, ...(metaSaved ? { meta: metaSaved } : {}) });
}
