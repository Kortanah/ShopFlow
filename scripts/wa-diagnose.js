require("dotenv").config();
const crypto = require("crypto");
const { promisify } = require("util");
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
const scrypt = promisify(crypto.scrypt);

async function decryptSecret(value) {
  if (!value) return null;
  if (!value.startsWith("enc.v1:")) return value; // legacy plaintext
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
  const appSecret = await decryptSecret(shop.waAppSecret);
  const verifyToken = await decryptSecret(shop.whatsappVerifyToken);
  const metaRow = await db.systemSetting.findUnique({ where: { key: "meta" } });
  const platformSecret = metaRow ? await decryptSecret((JSON.parse(metaRow.value).appSecret ?? null)) : null;
  console.log("== token length:", token?.length, "| prefix:", token?.slice(0, 8));
  console.log("== shop app secret length:", appSecret?.length, "| platform secret length:", platformSecret?.length);

  // 1. Verify token + phone number against real Graph API
  const res = await fetch(`https://graph.facebook.com/v21.0/${shop.waPhoneNumberId}?fields=id,display_phone_number,verified_name,quality_rating&access_token=${encodeURIComponent(token)}`);
  const data = await res.json();
  console.log("== Graph GET phone-number:", JSON.stringify(data).slice(0, 300));

  // 2. Check which WABA/app the token can see (diagnose webhook ownership)
  const res2 = await fetch(`https://graph.facebook.com/v21.0/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(token)}`);
  const dbg = await res2.json();
  if (dbg.data) {
    console.log("== token type:", dbg.data.token_type, "| app_id:", dbg.data.app_id, "| expires:", dbg.data.expires_at ? new Date(dbg.data.expires_at * 1000).toISOString() : "never", "| scopes:", JSON.stringify(dbg.data.granular_scopes?.filter(s => s.scope.includes("whatsapp")).map(s => s.scope)));
  } else {
    console.log("== debug_token:", JSON.stringify(dbg).slice(0, 200));
  }
  await db.$disconnect();
})().catch((e) => { console.error("ERR:", e.message); process.exit(1); });
