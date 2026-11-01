import { NextResponse, type NextRequest } from "next/server";

/**
 * Subdomain routing for deployed environments with wildcard DNS (*.shopflow.app).
 * A request to `marigold-market.shopflow.app/` is rewritten internally to
 * `/?sf_sub=marigold-market`; the SPA reads the query param server-side-invisible
 * and renders that shop. The /s/<slug> path and hash routes keep working everywhere.
 *
 * Reserved subdomains (www, app, api) pass through untouched, as do hosts without
 * a wildcard candidate (localhost, IPs, bare domains).
 */
const RESERVED = new Set(["www", "app", "api", "admin", "auth", "docs", "mail", "ftp", "cdn", "static"]);

export function proxy(req: NextRequest) {
  const host = req.headers.get("host") ?? "";
  const parts = host.split(":")[0].split(".").filter(Boolean);

  // candidate = first label of a 3+ label host (e.g. slug.shopflow.app)
  const candidate = parts.length >= 3 ? parts[0] : null;

  if (candidate && !RESERVED.has(candidate)) {
    const url = req.nextUrl.clone();
    // keep the path, tag the shop; the app renders the mini shop for it
    if (!url.searchParams.has("sf_sub")) {
      url.searchParams.set("sf_sub", candidate);
      return NextResponse.rewrite(url);
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next|favicon.ico|sw.js|manifest).*)"],
};
