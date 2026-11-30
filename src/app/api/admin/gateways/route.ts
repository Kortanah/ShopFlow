import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";
import { encryptSecret, decryptSecret, maskSecret } from "@/lib/crypto";
import { GATEWAY_PRESETS, gatewayFields } from "@/lib/gateways";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

const KINDS = new Set(["sms", "payment"]);

/** Mask every secret-looking value of a decrypted credentials object. */
async function maskedCredentials(kind: string, provider: string, stored: string | null) {
  if (!stored) return { credentials: {} as Record<string, string> };
  const plain = await decryptSecret(stored);
  if (!plain) return { credentials: {} };
  try {
    const obj = JSON.parse(plain) as Record<string, string>;
    const fields = gatewayFields(kind as "sms" | "payment", provider);
    const out: Record<string, string> = {};
    for (const f of fields) {
      const v = obj[f.name];
      out[f.name] = f.secret && v ? maskSecret(v) : (v ?? "");
    }
    return { credentials: out };
  } catch {
    return { credentials: {} };
  }
}

/** List every gateway config — credentials masked, never raw. */
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const rows = await db.gatewayConfig.findMany({ orderBy: [{ kind: "asc" }, { createdAt: "desc" }] });
  const gateways: {
    id: string;
    kind: string;
    provider: string;
    label: string;
    baseUrl: string;
    isActive: boolean;
    feePercent: number | null;
    credentials: Record<string, string>;
    updatedAt: Date;
  }[] = [];
  for (const g of rows) {
    const m = await maskedCredentials(g.kind, g.provider, g.credentials || null);
    gateways.push({
      id: g.id,
      kind: g.kind,
      provider: g.provider,
      label: g.label,
      baseUrl: g.baseUrl,
      isActive: g.isActive,
      feePercent: g.feePercent,
      credentials: m.credentials,
      updatedAt: g.updatedAt,
    });
  }
  return Response.json({ gateways });
}

/** Create or update a gateway config. Credentials are encrypted before they touch the DB. */
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const body = await req.json().catch(() => null);
  if (!body) return jsonError("Invalid body.");

  const kind = String(body.kind ?? "");
  if (!KINDS.has(kind)) return jsonError("Gateway kind must be sms or payment.");
  const provider = String(body.provider ?? "custom").trim();
  if (!GATEWAY_PRESETS[kind as "sms" | "payment"].some((p) => p.id === provider)) {
    return jsonError("Unknown gateway — pick one from the list.");
  }
  const label = String(body.label ?? "").trim().slice(0, 80);
  const baseUrl = String(body.baseUrl ?? "").trim();
  const isActive = body.isActive === true;
  const feeRaw = body.feePercent;
  const feePercent = feeRaw === null || feeRaw === undefined || feeRaw === "" ? null : Math.max(0, Math.min(50, Number(feeRaw)));
  if (kind === "payment" && feePercent !== null && !Number.isFinite(feePercent)) {
    return jsonError("Fee percent must be a number between 0 and 50.");
  }
  if (baseUrl) {
    try {
      const u = new URL(baseUrl);
      if (!/^https?:$/.test(u.protocol)) throw new Error("protocol");
    } catch {
      return jsonError("The base URL must be a valid http(s) URL.");
    }
  }
  if (provider === "custom" && !label) return jsonError("Give the custom gateway a name.");

  // Credentials: merge incoming values over stored ones so untouched masked
  // fields (shown as ••••1234) are not overwritten with the mask itself.
  const existing = body.id
    ? await db.gatewayConfig.findUnique({ where: { id: String(body.id) } })
    : null;
  let merged: Record<string, string> = {};
  if (existing?.credentials) {
    const prevPlain = await decryptSecret(existing.credentials);
    if (prevPlain) merged = (JSON.parse(prevPlain) as Record<string, string>) ?? {};
  }
  const incoming = (body.credentials ?? {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(incoming)) {
    const sv = String(v ?? "").trim();
    if (!sv) continue;
    if (sv.startsWith("••••")) continue; // a mask came back untouched — keep the stored secret
    merged[k] = sv;
  }
  const credentialsEnc = (await encryptSecret(JSON.stringify(merged))) ?? "";

  const data = {
    kind,
    provider,
    label,
    baseUrl,
    isActive,
    feePercent: kind === "payment" ? feePercent : null,
    credentials: credentialsEnc,
  };

  const row = existing
    ? await db.gatewayConfig.update({ where: { id: existing.id }, data })
    : await db.gatewayConfig.create({ data });

  // Payment kind: activating one gateway deactivates the others (one active
  // platform gateway per kind keeps "available" unambiguous for shops).
  if (isActive) {
    await db.gatewayConfig.updateMany({
      where: { kind, isActive: true, id: { not: row.id } },
      data: { isActive: false },
    });
  }
  return Response.json({ ok: true, id: row.id });
}

/** Remove a gateway config entirely. */
export async function DELETE(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return jsonError("Missing gateway id.");
  await db.gatewayConfig.delete({ where: { id } });
  return Response.json({ ok: true });
}
