import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";
import { publicOrigin } from "@/lib/origin";
import { decryptSecret } from "@/lib/crypto";

// Runs live network probes — never cache.
export const dynamic = "force-dynamic";

const WEBHOOK_PATH = "/api/public/whatsapp/webhook";

/**
 * The exact check Meta runs when you press "Validate and save" — executed from
 * the server so the owner can prove the handshake passes BEFORE Meta judges it.
 * Green ✓ = Meta's validation will pass. Red ✗ = the precise reason it won't.
 */
export async function GET(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);

  const url = new URL(req.url);
  const originParam = (url.searchParams.get("url") || "").trim();
  const derived = publicOrigin(req);
  const target = originParam || (derived ? `${derived}${WEBHOOK_PATH}` : "");

  if (!target) {
    return Response.json({
      ok: false,
      reason: "no-public-url",
      message:
        "✗ This app has no public address yet, so Meta has nothing to validate. Meta webhooks require a public HTTPS URL — open ShopFlow on its public domain (or deploy it there) and run this check again.",
    });
  }

  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return Response.json({ ok: false, reason: "bad-url", message: `✗ "${target}" is not a valid URL — copy the Callback URL with the copy button instead of typing it.` });
  }
  if (parsed.pathname !== WEBHOOK_PATH) {
    return Response.json({
      ok: false,
      reason: "wrong-path",
      message: `✗ The Callback URL path must be exactly ${WEBHOOK_PATH} — you gave "${parsed.pathname}". Meta would reject this. Copy the Callback URL from this page with the copy button.`,
    });
  }
  if (parsed.protocol !== "https:") {
    return Response.json({
      ok: false,
      reason: "not-https",
      message: `✗ Meta only validates HTTPS Callback URLs, but this one is ${parsed.protocol}//. Use the app's https:// public address.`,
    });
  }

  const shop = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { whatsappVerifyToken: true } });
  const token = await decryptSecret(shop?.whatsappVerifyToken ?? null);
  if (!token) {
    return Response.json({ ok: false, reason: "no-token", message: "✗ This shop has no verify token yet — reload the Integrations page so one is generated, then retry." });
  }

  // Meta's exact handshake: GET with hub.mode / hub.verify_token / hub.challenge,
  // expecting the challenge echoed back byte-for-byte with a 200 within ~5s.
  const challenge = `sf-${randomBytes(12).toString("hex")}`;
  const probe = `${parsed.origin}${WEBHOOK_PATH}?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(token)}&hub.challenge=${encodeURIComponent(challenge)}`;
  const started = Date.now();
  let status = 0;
  let body = "";
  let error: string | null = null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(probe, {
      headers: { "user-agent": "facebookplatform-WebhookValidation/+https://developers.facebook.com/docs", "cache-control": "no-cache" },
      signal: ctrl.signal,
      redirect: "follow",
    });
    status = res.status;
    body = (await res.text()).slice(0, 512);
  } catch (e) {
    error = e instanceof Error ? (e.name === "AbortError" ? "timed out after 8s" : e.message) : "network error";
  } finally {
    clearTimeout(timer);
  }
  const latencyMs = Date.now() - started;

  if (error) {
    return Response.json({
      ok: false,
      reason: "unreachable",
      status,
      latencyMs,
      message: `✗ The Callback URL is not reachable from the internet (${error}) — Meta's validation fails exactly the same way. The app must be up on its public HTTPS address while you validate; if you just woke the server, wait a few seconds and run this check again.`,
    });
  }
  if (status === 200 && body === challenge) {
    return Response.json({
      ok: true,
      status,
      latencyMs,
      message: `✓ Validation passes (${latencyMs}ms) — the public URL answered 200 with the exact challenge echo for this shop's verify token. Meta's "Validate and save" will pass with this exact Callback URL + Verify token pair.`,
    });
  }
  if (status === 200) {
    return Response.json({
      ok: false,
      reason: "wrong-body",
      status,
      latencyMs,
      message: `✗ The URL answered 200 but not with the challenge echo — the pasted Callback URL almost certainly points to the wrong path or a redirect page. Copy it from this page with the copy button (must end in ${WEBHOOK_PATH}).`,
    });
  }
  if (status === 403) {
    return Response.json({
      ok: false,
      reason: "token-mismatch",
      status,
      latencyMs,
      message: "✗ The server rejected the verify token (403). The Verify token pasted into Meta doesn't match this shop's token — copy it again from this page with the copy button; it must match exactly (no extra spaces).",
    });
  }

  const snippet = body.replace(/\s+/g, " ").trim().slice(0, 160);

  // Alibaba Cloud Function Compute with "Session Affinity" rejects every request
  // that lacks an internal x-session-id header — Meta (and any new visitor) can
  // never send it, so no webhook can ever validate on that host.
  if (/session affinity|x-session-id/i.test(body)) {
    return Response.json({
      ok: false,
      reason: "session-affinity",
      status,
      latencyMs,
      message:
        "✗ Your deployment platform rejected the request before it reached the app: it demands an internal 'x-session-id' header on every request (Alibaba Cloud Function Compute → Session Affinity is enabled). Meta can never send that header, so validation can never pass on this host. Fix: in the Alibaba FC console open your function → Configuration and turn Session Affinity (会话保持) OFF, then redeploy and run this check again — or host the app on a platform that accepts plain public HTTPS (Railway, Render, Fly, a VPS).",
    });
  }
  if (status === 502 || status === 503 || status === 504) {
    return Response.json({
      ok: false,
      reason: "backend-down",
      status,
      latencyMs,
      message: `✗ The platform answered ${status} — the edge is up but the app instance behind it is not healthy (the platform said: ${snippet || "no detail"}). Restart/redeploy the app on your host until its home page loads, then run this check again.`,
    });
  }
  return Response.json({
    ok: false,
    reason: "http-error",
    status,
    latencyMs,
    message: `✗ The URL answered HTTP ${status} — Meta needs a 200 with the challenge echo. The host replied: ${snippet || "(no body)"}.`,
  });
}
