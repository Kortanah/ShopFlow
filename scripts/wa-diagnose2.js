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
  const metaRow = await db.systemSetting.findUnique({ where: { key: "meta" } });
  const metaCfg = metaRow ? JSON.parse(metaRow.value) : {};
  const platformSecret = await decryptSecret(metaCfg.appSecret ?? null);
  console.log("platform appId:", metaCfg.appId, "| configId set:", Boolean(metaCfg.configId), "| secret hex-valid:", /^[0-9a-f]{32}$/i.test(platformSecret ?? ""), "| len:", platformSecret?.length);
  console.log("shop connected at:", shop.updatedAt);

  const waba = shop.waBusinessAccountId;
  // Which apps are subscribed to this WABA's webhooks?
  const res = await fetch(`https://graph.facebook.com/v21.0/${waba}/subscribed_apps?fields=id,name,whatsapp_webhook_configuration&access_token=${encodeURIComponent(token)}`);
  console.log("subscribed_apps:", JSON.stringify(await res.json()).slice(0, 500));

  // Does the platform app id+secret validate the shop token? (identifies issuing app)
  if (metaCfg.appId && platformSecret) {
    const res2 = await fetch(`https://graph.facebook.com/v21.0/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(metaCfg.appId + "|" + platformSecret)}`);
    const dbg = await res2.json();
    console.log("debug via platform app:", dbg.data ? { app_id: dbg.data.app_id, is_valid: dbg.data.is_valid, expires: dbg.data.expires_at ? new Date(dbg.data.expires_at * 1000).toISOString() : "never" } : JSON.stringify(dbg.error?.message).slice(0, 150));
  }
  await db.$disconnect();
})().catch((e) => { console.error("ERR:", e.message); process.exit(1); });
