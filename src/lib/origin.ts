/**
 * Derive the public HTTPS origin of this deployment from request headers.
 * Returns null on localhost/dev hosts where provider webhooks can't reach us —
 * callers use it to decide whether registering a real webhook makes sense.
 */
export function publicOrigin(req: Request): string | null {
  const host = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ?? req.headers.get("host") ?? "";
  if (!host) return null;
  if (/^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?$/.test(host)) return null;
  // Provider webhooks (Meta, Telegram) only validate HTTPS callbacks. Trust an
  // explicit https from the TLS-terminating proxy; if the proxy stays silent or
  // reports plain http (Next.js synthesizes x-forwarded-proto for the local hop),
  // still advertise https for any public host — an http callback can never pass
  // Meta's validation, so advertising it would only set the owner up to fail.
  const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const isLocalDev = /^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?$/.test(req.headers.get("x-forwarded-host") ?? "");
  const proto = forwardedProto === "https" || req.headers.get("x-forwarded-ssl") === "on" || !isLocalDev ? "https" : "http";
  return `${proto}://${host}`;
}
