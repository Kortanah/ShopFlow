import { db } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

/**
 * ── WhatsApp connection lifecycle (self-healing) ───────────────────────────
 *
 * A shop's WhatsApp connection breaks in three predictable ways, and every
 * one of them silences the agent:
 *
 *  1. The stored Cloud API token is SHORT-LIVED (Meta's API Setup page hands
 *     out 1-hour tokens). When it expires the agent can neither hear nor
 *     speak. Fix: exchange it for a long-lived (~60 day) token using the
 *     token's OWN app id + the shop's App Secret.
 *  2. The shop's Meta app is not SUBSCRIBED to the WhatsApp Business Account,
 *     so Meta never fires webhooks at us and inbound messages never arrive.
 *     Fix: POST /{waba-id}/subscribed_apps with the shop's own token.
 *  3. The App Secret is missing or wrong, so webhook signatures don't verify.
 *     Detected via debug_token pairing; surfaced to the owner, never hidden.
 *
 * `ensureWhatsAppLifecycle` runs after every credential save and can be
 * re-run any time from the Integrations page ("Check & repair connection").
 * Every step is reported honestly — the UI shows a green check only when a
 * step actually succeeded against the real Meta API.
 */

export type LifecycleStep = { key: string; ok: boolean; message: string };

export type LifecycleReport = {
  ok: boolean; // every critical step passed
  steps: LifecycleStep[];
  appId?: string | null;
  tokenExpiresAt?: string | null; // ISO
  longLived: boolean;
};

const GRAPH = "https://graph.facebook.com/v21.0";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

async function graphGet(path: string, params: Record<string, string>, timeoutMs = 10_000) {
  const qs = new URLSearchParams(params).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${GRAPH}/${path}${qs ? `?${qs}` : ""}`, { signal: controller.signal });
    return { ok: res.ok, data: await res.json().catch(() => null) };
  } finally {
    clearTimeout(timer);
  }
}

async function graphPost(path: string, params: Record<string, string>, timeoutMs = 10_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${GRAPH}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params).toString(),
      signal: controller.signal,
    });
    return { ok: res.ok, data: await res.json().catch(() => null) };
  } finally {
    clearTimeout(timer);
  }
}

/** Inspect a Cloud API token with debug_token (self-inspection needs no app secret). */
async function inspectToken(token: string) {
  const r = await graphGet("debug_token", { input_token: token, access_token: token });
  const d = r.data?.data;
  if (!d?.is_valid) return { ok: false as const, error: String(r.data?.error?.message ?? "Meta rejected the token") };
  return {
    ok: true as const,
    appId: String(d.app_id ?? ""),
    expiresAt: d.expires_at ? new Date(d.expires_at * 1000) : null,
    scopes: Array.isArray(d.granular_scopes) ? d.granular_scopes.map((s: any) => String(s.scope)) : [],
  };
}

export async function ensureWhatsAppLifecycle(shopId: string): Promise<LifecycleReport> {
  const shop = await db.shop.findUnique({ where: { id: shopId } });
  const steps: LifecycleStep[] = [];
  const fail = (report: LifecycleReport): LifecycleReport => report;

  if (!shop?.waAccessToken || !shop.waPhoneNumberId) {
    return fail({
      ok: false,
      longLived: false,
      steps: [{ key: "credentials", ok: false, message: "No WhatsApp credentials stored yet — finish the connection first." }],
    });
  }

  const token = await decryptSecret(shop.waAccessToken);
  const appSecret = await decryptSecret(shop.waAppSecret);
  if (!token) {
    return fail({
      ok: false,
      longLived: false,
      steps: [{ key: "credentials", ok: false, message: "The stored token could not be decrypted — reconnect WhatsApp." }],
    });
  }

  // ── Step 1: inspect the token ────────────────────────────────────────────
  const info = await inspectToken(token);
  if (!info.ok) {
    const note = "Meta rejected the stored token (expired or invalid). Generate a fresh one and reconnect — or press Reconnect.";
    await db.shop.update({ where: { id: shop.id }, data: { waLifecycleNote: note } }).catch(() => {});
    return fail({
      ok: false,
      longLived: false,
      steps: [{ key: "token", ok: false, message: `${note} (Meta said: ${info.error})` }],
    });
  }
  steps.push({
    key: "token",
    ok: true,
    message: `Token is valid${info.expiresAt ? ` — expires ${info.expiresAt.toISOString().slice(0, 10)}` : " (no expiry)"}.`,
  });

  // ── Step 2: short-lived token → long-lived token ─────────────────────────
  let currentToken = token;
  let expiresAt = info.expiresAt;
  let longLived = !expiresAt || expiresAt.getTime() - Date.now() > SEVEN_DAYS_MS;

  if (!longLived) {
    if (!appSecret) {
      steps.push({
        key: "exchange",
        ok: false,
        message: "The token is short-lived (it expires within days) and no App Secret is stored, so it can't be extended automatically. Paste the App Secret to fix this.",
      });
    } else if (!info.appId) {
      steps.push({ key: "exchange", ok: false, message: "Couldn't tell which Meta app issued the token — cannot extend it automatically." });
    } else {
      const r = await graphGet("oauth/access_token", {
        grant_type: "fb_exchange_token",
        client_id: info.appId,
        client_secret: appSecret,
        fb_exchange_token: token,
      });
      const newToken = r.data?.access_token ? String(r.data.access_token) : "";
      if (!newToken) {
        const msg = String(r.data?.error?.message ?? `Meta returned an error`);
        steps.push({
          key: "exchange",
          ok: false,
          message: `Couldn't extend the short-lived token (${msg}). The App Secret must belong to the same Meta app as the token, or generate a permanent System User token in Meta Business Settings → Users → System users.`,
        });
      } else {
        const re = await inspectToken(newToken);
        if (re.ok) {
          currentToken = newToken;
          expiresAt = re.expiresAt;
          longLived = !re.expiresAt || re.expiresAt.getTime() - Date.now() > SEVEN_DAYS_MS;
          await db.shop.update({
            where: { id: shop.id },
            data: { waAccessToken: await encryptSecret(newToken) },
          });
          steps.push({
            key: "exchange",
            ok: true,
            message: `Short-lived token exchanged for a long-lived one${re.expiresAt ? ` — valid until ${re.expiresAt.toISOString().slice(0, 10)}` : ""}.`,
          });
        } else {
          steps.push({ key: "exchange", ok: false, message: "The extended token failed verification — reconnect WhatsApp to be safe." });
        }
      }
    }
  }

  // ── Step 3: subscribe the app to the WABA so Meta fires webhooks ─────────
  let subscribed = false;
  if (shop.waBusinessAccountId) {
    const r = await graphPost(`${encodeURIComponent(shop.waBusinessAccountId)}/subscribed_apps`, {
      access_token: currentToken,
    });
    subscribed = Boolean(r.ok && (r.data?.success ?? true));
    if (subscribed) {
      const already = shop.waSubscribedAt ? "confirmed" : "set up";
      steps.push({ key: "subscribe", ok: true, message: `Meta webhook subscription ${already} for your WhatsApp Business Account.` });
    } else {
      const msg = String(r.data?.error?.message ?? "Meta refused the subscription request");
      steps.push({ key: "subscribe", ok: false, message: `Couldn't subscribe the app to your WhatsApp Business Account (${msg}).` });
    }
  } else {
    steps.push({ key: "subscribe", ok: false, message: "No WhatsApp Business Account id is stored — reconnect with the WABA id so webhooks can be subscribed." });
  }

  // ── Persist lifecycle state + honest note ────────────────────────────────
  const blocking = steps.filter((s) => !s.ok);
  const note = blocking.length
    ? `Needs attention: ${blocking.map((s) => s.message).join(" ")}`
    : "Connection verified — token valid, webhook subscription active.";
  await db.shop
    .update({
      where: { id: shop.id },
      data: {
        waAppId: info.appId || null,
        waTokenExpiresAt: expiresAt,
        waSubscribedAt: subscribed ? new Date() : shop.waSubscribedAt,
        waLifecycleNote: note,
      },
    })
    .catch(() => {});

  return {
    ok: blocking.length === 0,
    steps,
    appId: info.appId || null,
    tokenExpiresAt: expiresAt ? expiresAt.toISOString() : null,
    longLived,
  };
}
