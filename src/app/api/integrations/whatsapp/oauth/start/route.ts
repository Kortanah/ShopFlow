import { randomUUID } from "crypto";
import { cookies } from "next/headers";
import { requireShopContext, jsonError } from "@/lib/auth";
import { getMetaAppConfig } from "@/lib/meta-oauth";
import { publicOrigin } from "@/lib/origin";

// OAuth handshake — never cache.
export const dynamic = "force-dynamic";

/**
 * Kicks off WhatsApp Embedded Signup: 302 the popup straight to Meta's official
 * Facebook Login for Business dialog. Sets a short-lived state cookie that the
 * callback route checks, so the round-trip can't be forged.
 */
export async function GET(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);

  const cfg = await getMetaAppConfig();
  if (!cfg) {
    return new Response(
      "Embedded Signup isn't configured for this platform yet — ask the platform admin to add the Meta app in the admin panel.",
      { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } }
    );
  }

  const state = randomUUID().replace(/-/g, "");
  const jar = await cookies();
  jar.set("sf_wa_oauth", state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });

  const redirectUri = `${publicOrigin(req) || new URL(req.url).origin}/api/integrations/whatsapp/oauth/callback`;
  const params = new URLSearchParams({
    client_id: cfg.appId,
    config_id: cfg.configId,
    response_type: "code",
    override_default_response_type: "token",
    redirect_uri: redirectUri,
    state,
    display: "popup",
  });
  return new Response(null, {
    status: 302,
    headers: { location: `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}` },
  });
}
