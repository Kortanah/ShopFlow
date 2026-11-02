/**
 * Derive the public HTTPS origin of this deployment from request headers.
 * Returns null on localhost/dev hosts where provider webhooks can't reach us —
 * callers use it to decide whether registering a real webhook makes sense.
 */
export function publicOrigin(req: Request): string | null {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  if (!host) return null;
  if (/^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?$/.test(host)) return null;
  const proto = req.headers.get("x-forwarded-proto") ?? (host.includes("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
