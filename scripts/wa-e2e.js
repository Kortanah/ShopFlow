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
  const secret = process.env.SHOPFLOW_ENCRYPTION_KEY || process.env.SESSION_SECRET || "shopflow-dev-vault-key — set SHOPFLOW_ENCRYPTION_KEY in production";
  const key = await scrypt(secret, salt, 32);
  const [ivB64, tagB64, dataB64] = value.slice("enc.v1:".length).split(":");
  const dec = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
  dec.setAuthTag(Buffer.from(tagB64, "base64url"));
  return Buffer.concat([dec.update(Buffer.from(dataB64, "base64url")), dec.final()]).toString("utf8");
}
const BASE = "http://localhost:3000";
(async () => {
  const shop = await db.shop.findUnique({ where: { id: "cmvxycy820002u346s4wg6xnp" } });
  const verifyToken = await decryptSecret(shop.whatsappVerifyToken);
  const appSecret = await decryptSecret(shop.waAppSecret);

  // ── 1. Meta webhook verification handshake ──
  const hs = await fetch(`${BASE}/api/public/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(verifyToken)}&hub.challenge=CHALLENGE_12345`);
  console.log("1. handshake:", hs.status, await hs.text());

  // ── 2. Signed inbound message (exactly how Meta delivers) ──
  const wamid = "wamid.e2e" + Date.now();
  const payload = {
    object: "whatsapp_business_account",
    entry: [{
      id: shop.waBusinessAccountId,
      changes: [{
        value: {
          messaging_product: "whatsapp",
          metadata: { display_phone_number: shop.whatsappNumber, phone_number_id: shop.waPhoneNumberId },
          contacts: [{ profile: { name: "E2E Tester" }, wa_id: "15550009999" }],
          messages: [{ from: "15550009999", id: wamid, timestamp: String(Math.floor(Date.now() / 1000)), text: { body: "Hi! What do you have in stock today?" }, type: "text" }],
        },
        field: "messages",
      }],
    }],
  };
  const raw = JSON.stringify(payload);
  const sig = "sha256=" + crypto.createHmac("sha256", appSecret).update(raw).digest("hex");
  const post = await fetch(`${BASE}/api/public/whatsapp/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": sig },
    body: raw,
  });
  console.log("2. inbound POST:", post.status, await post.text());

  // ── 3. Wait for the background agent run, then inspect ──
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const ev = await db.channelEvent.findUnique({ where: { providerMessageId: wamid } });
    if (ev && ev.status === "processed") {
      const convs = await db.conversation.findMany({ where: { shopId: shop.id, customerPhone: { contains: "15550009999" } }, include: { messages: true } });
      console.log("3. event status:", ev.status, "| error:", ev.error ? ev.error.slice(0, 120) : null);
      for (const c of convs) {
        console.log("   conversation:", c.id, "channel:", c.channel, "simulated:", c.simulated, "status:", c.status);
        for (const m of c.messages) console.log("   -", m.role, ":", JSON.stringify(m.content.slice(0, 110)), "| meta:", m.meta?.slice(0, 140));
      }
      const outs = await db.outboundMessage.findMany({ where: { shopId: shop.id }, orderBy: { createdAt: "desc" }, take: 2 });
      for (const o of outs) console.log("   outbound:", o.provider, o.state, o.error ? "ERR: " + o.error.slice(0, 120) : "delivered ok");
      await db.$disconnect();
      return;
    }
  }
  console.log("3. TIMEOUT — event never processed");
  await db.$disconnect();
})().catch((e) => { console.error("ERR:", e); process.exit(1); });
