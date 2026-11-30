/**
 * Batch test: gateways CRUD + encryption at rest + model discovery + payments opt-in.
 * Run: bun scripts/test-gateways.ts   (dev server on :3000 must be running)
 */
const BASE = "http://localhost:3000";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function req(method: string, path: string, body?: unknown, cookie?: string) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json: any = null;
  try { json = await res.json(); } catch { /* non-JSON */ }
  const setCookie = res.headers.get("set-cookie");
  return { status: res.status, json, setCookie };
}

async function main() {
  console.log("— Admin session —");
  const adm = await req("POST", "/api/auth/admin/login", { email: "admin@shopflow.dev", password: "Admin#2026-Flow" });
  check("admin login via admin portal", adm.status === 200);
  const adminCookie = (adm.setCookie ?? "").split(";")[0];

  console.log("— Gateways CRUD —");
  const empty = await req("GET", "/api/admin/gateways", undefined, adminCookie);
  check("GET gateways (admin)", empty.status === 200 && Array.isArray(empty.json.gateways));

  const noAuth = await req("GET", "/api/admin/gateways");
  check("GET gateways without session → 404", noAuth.status === 404);

  const create = await req("POST", "/api/admin/gateways", {
    kind: "payment", provider: "stripe", isActive: true, feePercent: 2.5,
    credentials: { secretKey: "sk_test_supersecret9876", publishableKey: "pk_test_public" },
  }, adminCookie);
  check("create Stripe payment gateway (active, fee 2.5%)", create.status === 200 && create.json.ok, `id=${create.json?.id ?? "?"}`);
  const stripeId = create.json?.id as string;

  const list = await req("GET", "/api/admin/gateways", undefined, adminCookie);
  const stripe = list.json.gateways.find((g: any) => g.id === stripeId);
  check("list shows fee 2.5 + active", stripe?.feePercent === 2.5 && stripe?.isActive === true);
  check("secret masked, never raw", stripe?.credentials?.secretKey === "••••9876", stripe?.credentials?.secretKey);
  check("non-secret shown as-is", stripe?.credentials?.publishableKey === "pk_test_public");

  const createSms = await req("POST", "/api/admin/gateways", {
    kind: "sms", provider: "twilio", isActive: true,
    credentials: { accountSid: "AC123", apiKey: "twilio-token-abcdef" },
  }, adminCookie);
  check("create Twilio SMS gateway", createSms.status === 200 && createSms.json.ok);

  const badProvider = await req("POST", "/api/admin/gateways", { kind: "payment", provider: "notaprov" }, adminCookie);
  check("unknown provider rejected", badProvider.status === 400);

  const badUrl = await req("POST", "/api/admin/gateways", { kind: "sms", provider: "custom", baseUrl: "ftp://x", label: "X" }, adminCookie);
  check("bad base URL rejected", badUrl.status === 400);

  const feeClamp = await req("POST", "/api/admin/gateways", { kind: "payment", provider: "paystack", feePercent: 80 }, adminCookie);
  const clampedList = await req("GET", "/api/admin/gateways", undefined, adminCookie);
  const clamped = clampedList.json.gateways.find((g: any) => g.id === feeClamp.json?.id);
  check("fee clamped to ≤ 50", clamped?.feePercent === 50, `got ${clamped?.feePercent}`);

  const del = await req("DELETE", `/api/admin/gateways?id=${feeClamp.json?.id}`, undefined, adminCookie);
  check("delete gateway", del.status === 200 && del.json.ok);

  console.log("— Encryption at rest (DB row) —");
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();
  const row = await db.gatewayConfig.findUnique({ where: { id: stripeId } });
  const smsRow = createSms.json?.id ? await db.gatewayConfig.findUnique({ where: { id: createSms.json.id } }) : null;
  check("Stripe credentials stored as enc.v1 ciphertext", typeof row?.credentials === "string" && row.credentials.startsWith("enc.v1:"));
  check("ciphertext does not contain the plaintext secret", !(row?.credentials ?? "").includes("sk_test_supersecret9876"));
  check("Twilio credentials encrypted too", typeof smsRow?.credentials === "string" && smsRow.credentials.startsWith("enc.v1:"));
  await db.$disconnect();

  console.log("— AI model discovery —");
  const builtin = await req("POST", "/api/admin/ai/models", { provider: "built-in" }, adminCookie);
  check("built-in returns static model list", builtin.status === 200 && (builtin.json.models ?? []).length >= 4, `${builtin.json?.models?.length ?? 0} models`);

  const bogus = await req("POST", "/api/admin/ai/models", { provider: "openai", apiKey: "sk-bogus-key-000" }, adminCookie);
  check("openai with bogus key → graceful provider error", bogus.status === 502 && typeof bogus.json.error === "string", (bogus.json?.error ?? "").slice(0, 60));

  const noAdmin = await req("POST", "/api/admin/ai/models", { provider: "built-in" });
  check("model discovery is admin-only", noAdmin.status === 404);

  console.log("— Shop payments opt-in —");
  const owner = await req("POST", "/api/auth/login", { email: "owner@shopflow.demo", password: "demo1234" });
  check("owner login via user page", owner.status === 200);
  const ownerCookie = (owner.setCookie ?? "").split(";")[0];

  const optGet = await req("GET", "/api/shop/payments-option", undefined, ownerCookie);
  check("option available (Stripe active)", optGet.json.available === true);
  check("fee exposed to shop = 2.5%", optGet.json.feePercent === 2.5);
  check("provider label exposed", optGet.json.providerLabel === "Stripe");
  check("not opted in yet", optGet.json.optedIn === false);

  const optOn = await req("PUT", "/api/shop/payments-option", { optedIn: true }, ownerCookie);
  check("shop opts in", optOn.status === 200 && optOn.json.optedIn === true);

  const optOff = await req("PUT", "/api/shop/payments-option", { optedIn: false }, ownerCookie);
  check("shop opts back out", optOff.status === 200 && optOff.json.optedIn === false);

  console.log("— Deactivation → unavailable —");
  const deact = await req("POST", "/api/admin/gateways", { id: stripeId, kind: "payment", provider: "stripe", isActive: false, feePercent: 2.5, credentials: {} }, adminCookie);
  check("deactivate Stripe", deact.status === 200);
  const optGet2 = await req("GET", "/api/shop/payments-option", undefined, ownerCookie);
  check("option now unavailable for shops", optGet2.json.available === false);

  const react = await req("POST", "/api/admin/gateways", { id: stripeId, kind: "payment", provider: "stripe", isActive: true, feePercent: 2.5, credentials: {} }, adminCookie);
  const optGet3 = await req("GET", "/api/shop/payments-option", undefined, ownerCookie);
  check("re-activate → available again", react.status === 200 && optGet3.json.available === true && optGet3.json.feePercent === 2.5);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error("test crash:", e);
  process.exit(1);
});
