require("dotenv").config();
const crypto = require("crypto");
const { promisify } = require("util");
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
const scrypt = promisify(crypto.scrypt);

async function decryptSecret(value) {
  if (!value) return null;
  if (!value.startsWith("enc.v1:")) return value;
  const saltRow = await db.systemSetting.findUnique({ where: { key: "crypto" } });
  const salt = saltRow ? (JSON.parse(saltRow.value).salt ?? "") : "";
  const secret = process.env.SHOPFLOW_ENCRYPTION_KEY || process.env.SESSION_SECRET || "shopflow-dev-vault-key";
  const key = await scrypt(secret, salt, 32);
  const [ivB64, tagB64, dataB64] = value.slice("enc.v1:".length).split(":");
  const dec = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
  dec.setAuthTag(Buffer.from(tagB64, "base64url"));
  return Buffer.concat([dec.update(Buffer.from(dataB64, "base64url")), dec.final()]).toString("utf8");
}
async function encryptSecret(value) {
  const saltRow = await db.systemSetting.findUnique({ where: { key: "crypto" } });
  const salt = saltRow ? (JSON.parse(saltRow.value).salt ?? "") : "";
  const secret = process.env.SHOPFLOW_ENCRYPTION_KEY || process.env.SESSION_SECRET || "shopflow-dev-vault-key";
  const key = await scrypt(secret, salt, 32);
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([c.update(value, "utf8"), c.final()]);
  return `enc.v1:${iv.toString("base64url")}:${c.getAuthTag().toString("base64url")}:${enc.toString("base64url")}`;
}

(async () => {
  const shop = await db.shop.findUnique({ where: { id: "cmvxycy820002u346s4wg6xnp" } });
  const token = await decryptSecret(shop.waAccessToken);
  const shopSecret = await decryptSecret(shop.waAppSecret);
  const waba = shop.waBusinessAccountId;

  // 1. Exchange to long-lived (60 days)
  const ex = await (await fetch(`https://graph.facebook.com/v21.0/oauth/access_token?grant_type=fb_exchange_token&client_id=1290438946469221&client_secret=${encodeURIComponent(shopSecret)}&fb_exchange_token=${encodeURIComponent(token)}`)).json();
  if (!ex.access_token) { console.log("EXCHANGE FAILED:", JSON.stringify(ex.error?.message)); process.exit(1); }
  const longToken = ex.access_token;

  // 2. Verify expiry of the new token
  const dbg = await (await fetch(`https://graph.facebook.com/v21.0/debug_token?input_token=${encodeURIComponent(longToken)}&access_token=${encodeURIComponent("1290438946469221|" + shopSecret)}`)).json();
  const exp = dbg.data?.expires_at ? new Date(dbg.data.expires_at * 1000) : null;
  console.log("new token expires:", exp ? exp.toISOString() : "never (60d policy)");

  // 3. Store it (encrypted) + record expiry
  await db.shop.update({ where: { id: shop.id }, data: { waAccessToken: await encryptSecret(longToken) } });
  console.log("long-lived token stored in vault");

  // 4. Subscribe the token's app to the WABA so Meta fires webhooks
  const sub = await (await fetch(`https://graph.facebook.com/v21.0/${waba}/subscribed_apps`, { method: "POST", body: new URLSearchParams({ access_token: longToken }) })).json();
  console.log("subscribed_apps POST:", JSON.stringify(sub).slice(0, 200));

  // 5. Confirm subscription
  const confirm = await (await fetch(`https://graph.facebook.com/v21.0/${waba}/subscribed_apps?access_token=${encodeURIComponent(longToken)}`)).json();
  console.log("subscribed_apps now:", JSON.stringify(confirm.data ?? confirm).slice(0, 300));
  await db.$disconnect();
})().catch((e) => { console.error("ERR:", e.message); process.exit(1); });
