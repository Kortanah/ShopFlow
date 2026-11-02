import { randomUUID } from "crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { requireShopContext } from "@/lib/auth";
import { verifyWhatsAppCredentials } from "@/lib/whatsapp";
import {
  exchangeCodeForToken,
  exchangeLongLivedToken,
  getMetaAppConfig,
  listPhoneNumbers,
  popupBridge,
  resolveWabaId,
  subscribeWaba,
} from "@/lib/meta-oauth";
import { publicOrigin } from "@/lib/origin";
import { encryptSecret, reEncryptSecret } from "@/lib/crypto";

// OAuth callback — never cache.
export const dynamic = "force-dynamic";

/**
 * Meta redirects here after the Embedded Signup dialog with ?code=… (plus
 * waba_id / phone_number_id when the login configuration is an Embedded Signup
 * config). We exchange the code for a long-lived business token, resolve the
 * WABA + phone number, verify against the Graph API and connect the shop.
 */
export async function GET(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return popupBridge(req, { ok: false, message: "Your session expired — sign in again and retry the connection." });

  const url = new URL(req.url);
  const cfg = await getMetaAppConfig();
  if (!cfg) return popupBridge(req, { ok: false, message: "Embedded Signup isn't configured for this platform yet." });

  const userError = url.searchParams.get("error_description") ?? url.searchParams.get("error_message");
  if (userError) return popupBridge(req, { ok: false, message: `Meta's dialog was closed: ${userError}` });

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return popupBridge(req, { ok: false, message: "Meta didn't return an authorization code — please retry." });

  const jar = await cookies();
  const expectedState = jar.get("sf_wa_oauth")?.value ?? "";
  jar.delete("sf_wa_oauth");
  if (!expectedState || expectedState !== state) {
    return popupBridge(req, { ok: false, message: "This callback doesn't match the request that opened the dialog (state check failed). Please retry." });
  }

  const redirectUri = `${publicOrigin(req) || url.origin}/api/integrations/whatsapp/oauth/callback`;

  // 1. code → short-lived token → long-lived business token
  const short = await exchangeCodeForToken(code, redirectUri, cfg);
  if (!short.ok) return popupBridge(req, { ok: false, message: short.error });
  const long = await exchangeLongLivedToken(short.token, cfg);
  if (!long.ok) return popupBridge(req, { ok: false, message: long.error });
  const token = long.token;

  // 2. which WABA + phone number did the owner connect?
  const waba = await resolveWabaId(token, cfg, url.searchParams.get("waba_id"));
  if (!waba.ok) return popupBridge(req, { ok: false, message: waba.error });

  let phoneNumberId = url.searchParams.get("phone_number_id") ?? "";
  let displayPhone = "";
  if (phoneNumberId) {
    const v = await verifyWhatsAppCredentials({ accessToken: token, phoneNumberId });
    if (!v.ok) return popupBridge(req, { ok: false, message: v.error });
    displayPhone = v.displayPhone;
  } else {
    const nums = await listPhoneNumbers(waba.wabaId, token);
    if (!nums.ok) return popupBridge(req, { ok: false, message: nums.error });
    phoneNumberId = nums.numbers[0].id;
    displayPhone = String(nums.numbers[0].display_phone_number ?? "");
  }

  // 3. connect the shop (same fields the guided setup writes) — tokens encrypted at rest
  const current = await db.shop.findUnique({ where: { id: ctx.shop.id }, select: { whatsappVerifyToken: true } });
  await db.shop.update({
    where: { id: ctx.shop.id },
    data: {
      waAccessToken: await encryptSecret(token),
      waPhoneNumberId: phoneNumberId,
      waBusinessAccountId: waba.wabaId,
      whatsappNumber: displayPhone || undefined,
      whatsappStatus: "connected",
      whatsappEnabled: true,
      whatsappVerifyToken: current?.whatsappVerifyToken
        ? await reEncryptSecret(current.whatsappVerifyToken)
        : await encryptSecret(`sf-${randomUUID().replace(/-/g, "")}`),
    },
  });

  // 4. best-effort: ask Meta to deliver this WABA's webhooks to our app
  const subscribed = await subscribeWaba(waba.wabaId, token);

  return popupBridge(req, {
    ok: true,
    message: `${displayPhone ? `${displayPhone} is` : "Your number is"} live on the Meta Cloud API${subscribed ? "" : " — webhooks will start flowing once the app subscription is confirmed in Meta Business Settings"}.`,
  });
}
