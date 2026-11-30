import { db } from "@/lib/db";

/**
 * Platform-level configuration that admins manage from the admin panel
 * (SystemSetting key "platform") instead of editing backend code.
 * Every value has a safe default; unknown/invalid stored values fall back.
 */

export type PlatformSettings = {
  /** Max photos per product (cost control for storage + mini-shop page weight). */
  maxImagesPerProduct: number;
  /** Max size of one uploaded product photo after client-side downscale, in KB. */
  maxImageKb: number;
  /** Stock level at which the inventory view flags a product as low. */
  lowStockThreshold: number;
  /** Whether visitors can order through the mini shop app (in-app checkout). */
  siteOrdersEnabled: boolean;
};

export const PLATFORM_DEFAULTS: PlatformSettings = {
  maxImagesPerProduct: 5,
  maxImageKb: 600,
  lowStockThreshold: 5,
  siteOrdersEnabled: true,
};

const KEY = "platform";

export async function getPlatformSettings(): Promise<PlatformSettings> {
  try {
    const row = await db.systemSetting.findUnique({ where: { key: KEY } });
    if (!row) return { ...PLATFORM_DEFAULTS };
    const raw = JSON.parse(row.value) as Partial<PlatformSettings>;
    const num = (v: unknown, dflt: number, min: number, max: number) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : dflt;
    };
    return {
      maxImagesPerProduct: num(raw.maxImagesPerProduct, PLATFORM_DEFAULTS.maxImagesPerProduct, 1, 10),
      maxImageKb: num(raw.maxImageKb, PLATFORM_DEFAULTS.maxImageKb, 50, 2048),
      lowStockThreshold: num(raw.lowStockThreshold, PLATFORM_DEFAULTS.lowStockThreshold, 0, 999),
      siteOrdersEnabled: typeof raw.siteOrdersEnabled === "boolean" ? raw.siteOrdersEnabled : PLATFORM_DEFAULTS.siteOrdersEnabled,
    };
  } catch {
    return { ...PLATFORM_DEFAULTS };
  }
}

export async function savePlatformSettings(patch: Partial<PlatformSettings>): Promise<PlatformSettings> {
  const current = await getPlatformSettings();
  const next: PlatformSettings = { ...current, ...patch };
  const value = JSON.stringify(next);
  await db.systemSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
  return next;
}
