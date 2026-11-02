import { requireShopContext, jsonError } from "@/lib/auth";
import { getMetaAppConfig } from "@/lib/meta-oauth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Tells the integrations page whether the platform's Meta app is configured, so owners get the one-tap "Connect with Facebook" dialog. */
export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const cfg = await getMetaAppConfig();
  return Response.json({ available: Boolean(cfg), appId: cfg?.appId ?? null });
}
