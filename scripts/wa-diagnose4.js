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
  const waba = shop.waBusinessAccountId;
  for (const v of ["v22.0", "v23.0"]) {
    const r = await (await fetch(`https://graph.facebook.com/${v}/${waba}/whatsapp_webhook_configuration?access_token=${encodeURIComponent(token)}`)).json();
    console.log(v, "GET webhook_configuration:", JSON.stringify(r).slice(0, 250));
  }
  // App-level: can we read the app's webhook configuration?
  const appR = await (await fetch(`https://graph.facebook.com/v21.0/1290438946469221?fields=name,whatsapp_webhook_configuration&access_token=${encodeURIComponent(token)}`)).json();
  console.log("app node:", JSON.stringify(appR).slice(0, 300));
  await db.$disconnect();
})().catch((e) => { console.error("ERR:", e.message); process.exit(1); });
