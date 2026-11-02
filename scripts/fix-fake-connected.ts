import { PrismaClient } from "@prisma/client";
const p = new PrismaClient();

/**
 * One-time migration: shops marked "connected" without real Cloud API
 * credentials can never receive or send anything — demote them to "pending"
 * so the UI shows the truth (Setup incomplete) and prompts to finish.
 */
const main = async () => {
  const shops = await p.shop.findMany({
    where: { whatsappStatus: "connected" },
    select: { id: true, name: true, waAccessToken: true, waPhoneNumberId: true },
  });
  let fixed = 0;
  for (const s of shops) {
    if (!s.waAccessToken || !s.waPhoneNumberId) {
      await p.shop.update({ where: { id: s.id }, data: { whatsappStatus: "pending" } });
      fixed += 1;
      console.log(`demoted to pending: ${s.name} (${s.id})`);
    }
  }
  console.log(`done — ${fixed} of ${shops.length} connected shops demoted`);
  await p.$disconnect();
};
main();
