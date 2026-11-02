/**
 * End-to-end webhook verification (Phase W1) — signs a Meta-style inbound
 * message with the platform App Secret read from the encrypted vault and
 * POSTs it to the real webhook. The secret itself is never printed.
 */
const { createHmac, createDecipheriv, scryptSync } = require("crypto");
const { PrismaClient } = require("@prisma/client");

const DB = new PrismaClient();
const WEBHOOK = "http://localhost:3000/api/public/whatsapp/webhook";

async function main() {
  // 1. read + decrypt the platform meta app secret (never printed)
  const row = await DB.systemSetting.findUnique({ where: { key: "meta" } });
  if (!row) throw new Error("no meta setting");
  const { appSecret: enc } = JSON.parse(row.value);
  const cryptoRow = await DB.systemSetting.findUnique({ where: { key: "crypto" } });
  const salt = cryptoRow ? String(JSON.parse(cryptoRow.value).salt ?? "") : "";
  const master =
    process.env.SHOPFLOW_ENCRYPTION_KEY?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    "shopflow-dev-vault-key — set SHOPFLOW_ENCRYPTION_KEY in production";
  const key = scryptSync(master, salt, 32);
  const [, ivB64, tagB64, ctB64] = enc.split(":");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
  d.setAuthTag(Buffer.from(tagB64, "base64url"));
  const secret = Buffer.concat([d.update(Buffer.from(ctB64, "base64url")), d.final()]).toString("utf8");
  console.log("platform app secret: decrypted OK (hidden), length", secret.length);

  // 2. realistic Meta inbound payload — display number WITHOUT trunk zero,
  //    phone_number_id that matches no shop (proves tolerant tail matching)
  const payload = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "1234567890",
        changes: [
          {
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "15556017965", phone_number_id: "000000000000000" },
              contacts: [{ profile: { name: "E2E Verify" }, wa_id: "15551234567" }],
              messages: [
                {
                  from: "15551234567",
                  id: "wamid.e2e." + Date.now(),
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  text: { body: "Hello! Do you have fresh sourdough today?" },
                  type: "text",
                },
              ],
            },
            field: "messages",
          },
        ],
      },
    ],
  };
  const raw = JSON.stringify(payload);
  const sig = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");

  // 3. POST with a correct signature — must be accepted now
  const res = await fetch(WEBHOOK, {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": sig },
    body: raw,
  });
  console.log("signed POST →", res.status, await res.text());

  // 4. wait for the background pipeline (store → agent → outbound)
  await new Promise((r) => setTimeout(r, 25000));

  const conv = await DB.conversation.findFirst({
    where: { customerName: "E2E Verify" },
    orderBy: { createdAt: "desc" },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  if (!conv) return console.log("RESULT: no conversation created — pipeline broken");
  console.log("conversation:", conv.id.slice(-8), "shop:", conv.shopId.slice(-6), "status:", conv.status);
  for (const m of conv.messages) {
    const meta = m.meta ? JSON.parse(m.meta) : {};
    console.log("  msg", m.role, "→", JSON.stringify(m.content.slice(0, 90)), "delivery:", meta.delivery ?? "-");
  }
  const ob = await DB.outboundMessage.findFirst({ where: { conversationId: conv.id }, orderBy: { createdAt: "desc" } });
  if (ob) console.log("outbound:", ob.provider, ob.state, (ob.error || "").slice(0, 160));
  const ev = await DB.channelEvent.findFirst({ where: { providerMessageId: payload.entry[0].changes[0].value.messages[0].id } });
  if (ev) console.log("channelEvent:", ev.status, (ev.error || "").slice(0, 120));

  // 5. negative test: a wrong signature must still be dropped
  const bad = await fetch(WEBHOOK, {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=" + "0".repeat(64) },
    body: raw,
  });
  console.log("bad-signature POST →", bad.status, await bad.text());
  process.exit(0);
}
main().catch((e) => { console.error("ERR:", e.message); process.exit(1); });
