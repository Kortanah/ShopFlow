import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";

/**
 * Meta platform app configuration + OAuth (Facebook Login for Business) helpers
 * for WhatsApp Embedded Signup.
 *
 * The platform admin configures the Meta app once (admin panel → Meta app):
 *  - appId      — the Meta app id (App settings → Basic)
 *  - appSecret  — the app secret (stored AES-256-GCM encrypted, used server-side
 *                 only, never sent to browsers)
 *  - configId   — the Facebook Login for Business configuration id that enables
 *                 WhatsApp Embedded Signup for shop owners.
 *
 * Shop owners then click "Connect with Facebook": the official dialog collects
 * their WhatsApp Business Account, and this module exchanges the returned
 * authorization code for a business access token and resolves the phone number.
 */

export type MetaAppConfig = { appId: string; appSecret: string; configId: string };

export async function getMetaAppConfig(): Promise<MetaAppConfig | null> {
  const row = await db.systemSetting.findUnique({ where: { key: "meta" } });
  const fromDb = row ? (JSON.parse(row.value) as Partial<MetaAppConfig>) : null;
  const appId = fromDb?.appId?.trim() || process.env.META_APP_ID?.trim() || "";
  const appSecret = (await decryptSecret(fromDb?.appSecret ?? null))?.trim() || process.env.META_APP_SECRET?.trim() || "";
  const configId = fromDb?.configId?.trim() || process.env.META_CONFIG_ID?.trim() || "";
  if (!appId || !appSecret || !configId) return null;
  return { appId, appSecret, configId };
}

export const GRAPH = "https://graph.facebook.com/v21.0";

async function graphGet(path: string, params: Record<string, string>, timeoutMs = 10_000): Promise<{ ok: boolean; status: number; data: any }> {
  const qs = new URLSearchParams(params).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${GRAPH}/${path}${qs ? `?${qs}` : ""}`, { signal: controller.signal });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

/** Step 1: authorization code → short-lived user access token. */
export async function exchangeCodeForToken(code: string, redirectUri: string, cfg: MetaAppConfig) {
  const r = await graphGet("oauth/access_token", {
    client_id: cfg.appId,
    client_secret: cfg.appSecret,
    redirect_uri: redirectUri,
    code,
  });
  const token = r.data?.access_token ? String(r.data.access_token) : "";
  if (!r.ok || !token) {
    const msg = String(r.data?.error?.message ?? `Meta returned HTTP ${r.status}`);
    return { ok: false as const, error: `Meta rejected the authorization code — ${msg}` };
  }
  return { ok: true as const, token };
}

/** Step 2: short-lived → long-lived business token (roughly 60 days, renewable). */
export async function exchangeLongLivedToken(shortToken: string, cfg: MetaAppConfig) {
  const r = await graphGet("oauth/access_token", {
    grant_type: "fb_exchange_token",
    client_id: cfg.appId,
    client_secret: cfg.appSecret,
    fb_exchange_token: shortToken,
  });
  const token = r.data?.access_token ? String(r.data.access_token) : "";
  if (!r.ok || !token) {
    const msg = String(r.data?.error?.message ?? `Meta returned HTTP ${r.status}`);
    return { ok: false as const, error: `Couldn't extend the Meta token — ${msg}` };
  }
  return { ok: true as const, token };
}

/** Which WABA did the owner connect? Embedded Signup passes waba_id directly; debug_token is the fallback. */
export async function resolveWabaId(token: string, cfg: MetaAppConfig, explicit?: string | null) {
  if (explicit) return { ok: true as const, wabaId: explicit };
  const r = await graphGet("debug_token", {
    input_token: token,
    access_token: `${cfg.appId}|${cfg.appSecret}`,
  });
  const scopes = r.data?.data?.granular_scopes;
  if (Array.isArray(scopes)) {
    for (const s of scopes) {
      if (s?.scope === "whatsapp_business_management" && Array.isArray(s.target_ids) && s.target_ids.length) {
        return { ok: true as const, wabaId: String(s.target_ids[0]) };
      }
    }
  }
  return { ok: false as const, error: "Couldn't tell which WhatsApp Business Account was connected — reconnect and pick an account in Meta's dialog." };
}

/** List the numbers on a WABA so we can resolve the phone number id. */
export async function listPhoneNumbers(wabaId: string, token: string) {
  const r = await graphGet(`${encodeURIComponent(wabaId)}/phone_numbers`, {
    fields: "id,display_phone_number,verified_name,quality_rating",
    access_token: token,
  });
  const list = Array.isArray(r.data?.data) ? r.data.data : [];
  if (!r.ok || !list.length) {
    const msg = String(r.data?.error?.message ?? `Meta returned HTTP ${r.status}`);
    return { ok: false as const, error: `Couldn't read phone numbers from the WhatsApp Business Account — ${msg}` };
  }
  return { ok: true as const, numbers: list as { id: string; display_phone_number?: string; verified_name?: string }[] };
}

/** Best-effort: subscribe the ShopFlow app to the WABA so webhooks fire. */
export async function subscribeWaba(wabaId: string, token: string): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${GRAPH}/${encodeURIComponent(wabaId)}/subscribed_apps?access_token=${encodeURIComponent(token)}`, {
      method: "POST",
      signal: controller.signal,
    });
    clearTimeout(timer);
    const data = await res.json().catch(() => null);
    return Boolean(res.ok && (data?.success ?? true));
  } catch {
    return false;
  }
}

/** HTML bridge page the OAuth popup lands on — tells the opener the result and closes itself. */
export function popupBridge(req: Request, result: { ok: boolean; message: string }): Response {
  const origin = new URL(req.url).origin;
  const payload = JSON.stringify({ type: "sf-wa-oauth", ...result }).replace(/</g, "\\u003c");
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>WhatsApp connection · ShopFlow</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f5f1;font-family:ui-sans-serif,system-ui,sans-serif;color:#1c1c1a}
  .card{max-width:340px;padding:28px;border-radius:24px;border:2px solid #e5e2da;background:#fff;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.08)}
  .icon{width:52px;height:52px;margin:0 auto 14px;border-radius:16px;display:grid;place-items:center;font-size:26px;background:${result.ok ? "#0d5c3f1a" : "#f1a33c26"};color:${result.ok ? "#0d5c3f" : "#8a5a13"}}
  p{margin:0;font-size:14px;line-height:1.6;color:#6b6860}
  b{display:block;margin-bottom:6px;font-size:16px;color:#1c1c1a}
</style></head><body>
<div class="card"><div class="icon">${result.ok ? "✓" : "!"}</div>
<b>${result.ok ? "WhatsApp connected" : "Connection not completed"}</b>
<p>${result.message.replace(/</g, "&lt;")}</p>
<p style="margin-top:12px;font-size:12px">You can close this window.</p></div>
<script>
try { if (window.opener) window.opener.postMessage(${payload}, ${JSON.stringify(origin)}); } catch (e) {}
setTimeout(function () { try { window.close(); } catch (e) {} window.location.replace(${JSON.stringify(`${origin}/#/app/integrations`)}); }, 900);
</script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
