/**
 * The mini shop's accent themes — one source of truth for the picker in the
 * shop builder, the mini shop itself and the PWA manifest. Ten popular colors
 * small shops actually use.
 */
export const ACCENTS: { key: string; label: string; hex: string }[] = [
  { key: "marigold", label: "Marigold", hex: "#f1a33c" },
  { key: "canopy", label: "Deep green", hex: "#0d5c3f" },
  { key: "terracotta", label: "Terracotta", hex: "#a4603a" },
  { key: "ocean", label: "Ocean blue", hex: "#0369a1" },
  { key: "royal", label: "Royal indigo", hex: "#4f46e5" },
  { key: "plum", label: "Plum purple", hex: "#7c3aed" },
  { key: "rose", label: "Rose", hex: "#e11d48" },
  { key: "crimson", label: "Crimson", hex: "#dc2626" },
  { key: "teal", label: "Teal", hex: "#0f766e" },
  { key: "navy", label: "Midnight navy", hex: "#1e3a5f" },
];

export const ACCENT_HEX: Record<string, string> = Object.fromEntries(ACCENTS.map((a) => [a.key, a.hex]));

export function accentHex(key: string | null | undefined): string {
  return ACCENT_HEX[key ?? ""] ?? ACCENT_HEX.marigold;
}
