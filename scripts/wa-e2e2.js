require("dotenv").config();
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
const BASE = "http://localhost:3000";
(async () => {
  const wamid = "wamid.unsigned" + Date.now();
  const payload = {
    object: "whatsapp_business_account",
    entry: [{ id: "1772864980681511", changes: [{ value: {
      messaging_product: "whatsapp",
      metadata: { display_phone_number: "+1 555-601-7965", phone_number_id: "1532780396575178" },
      contacts: [{ profile: { name: "Unsigned Test" }, wa_id: "15550008888" }],
      messages: [{ from: "15550008888", id: wamid, timestamp: String(Math.floor(Date.now() / 1000)), text: { body: "unsigned resilience test" }, type: "text" }],
    }, field: "messages" }] }],
  };
  const post = await fetch(`${BASE}/api/public/whatsapp/webhook`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  console.log("unsigned POST:", post.status, await post.text());
  for (let i = 0; i < 25; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const ev = await db.channelEvent.findUnique({ where: { providerMessageId: wamid } });
    if (ev && (ev.status === "processed" || ev.status === "failed")) {
      console.log("event:", ev.status, "| warning recorded:", ev.error ? ev.error.slice(0, 130) : "NONE");
      await db.$disconnect(); return;
    }
  }
  console.log("TIMEOUT"); await db.$disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
