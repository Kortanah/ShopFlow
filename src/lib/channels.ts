/** Shared channel + subdomain helpers used by both server and client. */

export const CHANNELS = ["whatsapp", "telegram"] as const;
export type Channel = (typeof CHANNELS)[number] | "test";

export const CHANNEL_LABEL: Record<string, string> = {
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  test: "Test",
  site: "Mini shop",
};

export const CHANNEL_COLOR: Record<string, string> = {
  whatsapp: "text-canopy bg-canopy/10",
  telegram: "text-sky-700 bg-sky-500/10 dark:text-sky-400",
  test: "text-muted-foreground bg-muted",
};

export function isChannel(v: unknown): v is Channel {
  return typeof v === "string" && (CHANNELS as readonly string[]).includes(v) || v === "test";
}

// ── Subdomains ──────────────────────────────────────────────────────────────

/** Reserved names that can never become shop subdomains. */
export const RESERVED_SUBDOMAINS = new Set([
  "www", "app", "api", "admin", "auth", "docs", "help", "mail", "ftp",
  "shopflow", "dashboard", "onboarding", "static", "cdn", "assets",
]);

export function slugifySubdomain(input: string) {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
}

/** Validate a requested subdomain; returns an error message or null. */
export function validateSubdomain(slug: string): string | null {
  if (!slug) return "Pick a name for your shop's web address.";
  if (slug.length < 3) return "Too short — use at least 3 characters.";
  if (slug.length > 30) return "Too long — 30 characters max.";
  if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(slug)) {
    return "Use lowercase letters, numbers and hyphens. Must start and end with a letter or number.";
  }
  if (RESERVED_SUBDOMAINS.has(slug)) return `"${slug}" is reserved — please choose another name.`;
  return null;
}

/** The public URL for a shop: subdomain when deployed with wildcard DNS, hash path in the sandbox. */
export function shopPublicPaths(slug: string) {
  return {
    path: `/s/${slug}`,
    subdomain: `https://${slug}.shopflow.app`,
  };
}
