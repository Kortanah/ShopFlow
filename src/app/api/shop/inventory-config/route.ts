import { requireShopContext, jsonError } from "@/lib/auth";
import { getPlatformSettings } from "@/lib/platform-settings";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Shop-facing platform thresholds (safe values only — no secrets). */
export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const platform = await getPlatformSettings();
  return Response.json(platform);
}
