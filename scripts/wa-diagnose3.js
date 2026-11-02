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

(async () => {
  const shop = await db.shop.findUnique({ where: { id: "cmvxycy820002u346s4wg6xnp" } });
  const token = await decryptSecret(shop.waAccessToken);
  const shopSecret = await decryptSecret(shop.waAppSecret);
  const waba = shop.waBusinessAccountId;

  // 1. Does the shop's app secret pair with the token's issuing app (1290438946469221)?
  const dbg = await (await fetch(`https://graph.facebook.com/v21.0/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent("1290438946469221|" + shopSecret)}`)).json();
  console.log("debug via token-app+shop-secret:", dbg.data ? { is_valid: dbg.data.is_valid, app_id: dbg.data.app_id, expires: dbg.data.expires_at ? new Date(dbg.data.expires_at * 1000).toISOString() : "never" } : "FAIL: " + JSON.stringify(dbg.error?.message));

  // 2. Try the long-lived exchange with the token's own app + shop secret
  const ex = await (await fetch(`https://graph.facebook.com/v21.0/oauth/access_token?grant_type=fb_exchange_token&client_id=1290438946469221&client_secret=${encodeURIComponent(shopSecret)}&fb_exchange_token=${encodeURIComponent(token)}`)).json();
  console.log("exchange result:", ex.access_token ? { gotToken: true, len: ex.access_token.length } : "FAIL: " + JSON.stringify(ex.error?.message ?? ex).slice(0, 200));

  // 3. Check WABA-level webhook configuration endpoint
  const wc = await (await fetch(`https://graph.facebook.com/v21.0/${waba}/whatsapp_webhook_configuration?access_token=${encodeURIComponent(token)}`)).json();
  console.log("webhook_configuration GET:", JSON.stringify(wc).slice(0, 300));

  // 4. Current webhook fields on the WABA
  const wabaFields = await (await fetch(`https://graph.facebook.com/v21.0/${waba}?fields=id,name,webhook_configuration,account_review_status,health&access_token=${encodeURIComponent(token)}`)).json();
  console.log("waba fields:", JSON.stringify(wabaFields).slice(0, 400));
  await db.$disconnect();
})().catch((e) => { console.error("ERR:", e.message); process.exit(1); });
