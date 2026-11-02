const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
(async () => {
  const rows = await db.systemSetting.findMany();
  for (const r of rows) {
    let v = r.value;
    if (r.key === "meta") { try { const j = JSON.parse(v); v = JSON.stringify({ appSecretSet: Boolean(j.appSecret), appSecretPrefix: j.appSecret ? String(j.appSecret).slice(0, 8) : null }); } catch {} }
    if (r.key === "ai") { try { const j = JSON.parse(v); v = JSON.stringify({ provider: j.provider, wire: j.wire, baseUrl: j.baseUrl, model: j.model, keySet: Boolean(j.apiKey) }); } catch {} }
    console.log(r.key, "=", v.slice(0, 200));
  }
  await db.$disconnect();
})().catch((e) => { console.error(e.message); process.exit(1); });
