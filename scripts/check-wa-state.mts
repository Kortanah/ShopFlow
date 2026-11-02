import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const shops = await db.shop.findMany({
  select: { id: true, name: true, whatsappStatus: true, whatsappEnabled: true, whatsappNumber: true, waPhoneNumberId: true, waAccessToken: true, waAppSecret: true, whatsappVerifyToken: true },
});
console.log(JSON.stringify(shops.map(s => ({
  id: s.id, name: s.name, waStatus: s.whatsappStatus, enabled: s.whatsappEnabled, number: s.whatsappNumber,
  phoneId: s.waPhoneNumberId, tokenSet: Boolean(s.waAccessToken), appSecretSet: Boolean(s.waAppSecret), verifyTokenSet: Boolean(s.whatsappVerifyToken),
})), null, 1));
const profiles = await db.agentProfile.findMany({ select: { shopId: true, enabled: true } });
console.log("agentProfiles:", JSON.stringify(profiles));
const ai = await db.systemSetting.findUnique({ where: { key: "ai" } });
if (ai) { const v = JSON.parse(ai.value); console.log("AI setting: provider=", v.provider, "model=", v.model, "keySet=", Boolean(v.apiKey)); }
else console.log("AI setting: none (built-in fallback)");
const meta = await db.systemSetting.findUnique({ where: { key: "meta" } });
if (meta) { const v = JSON.parse(meta.value); console.log("Meta platform: appId=", v.appId ?? "(none)", "appSecretSet=", Boolean(v.appSecret), "configId=", v.configId ?? "(none)"); }
else console.log("Meta platform setting: none");
await db.$disconnect();
