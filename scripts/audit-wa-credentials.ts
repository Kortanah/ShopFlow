import { PrismaClient } from "@prisma/client";
import { decryptSecret } from "../src/lib/crypto";
const p = new PrismaClient();

/**
 * Audit: every shop with stored WhatsApp credentials gets its token checked
 * against the REAL Meta Graph API. Shops Meta rejects are demoted to "pending"
 * so the UI never claims a live connection that can't deliver.
 */
const main = async () => {
  const shops = await p.shop.findMany({
    where: { waAccessToken: { not: null } },
    select: { id: true, name: true, waAccessToken: true, waPhoneNumberId: true, whatsappStatus: true },
  });
  for (const s of shops) {
    const token = await decryptSecret(s.waAccessToken);
    if (!token || !s.waPhoneNumberId) {
      console.log(`${s.name}: no usable token/phoneId → pending`);
      await p.shop.update({ where: { id: s.id }, data: { whatsappStatus: "pending" } });
      continue;
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(s.waPhoneNumberId)}?fields=id,display_phone_number,verified_name&access_token=${encodeURIComponent(token)}`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      const data = await res.json().catch(() => null);
      if (res.ok && data?.id) {
        console.log(`${s.name}: VERIFIED by Meta (${data.display_phone_number ?? "?"}) — stays connected`);
      } else {
        const msg = String(data?.error?.message ?? `HTTP ${res.status}`).slice(0, 120);
        console.log(`${s.name}: Meta REJECTED → pending (${msg})`);
        await p.shop.update({ where: { id: s.id }, data: { whatsappStatus: "pending" } });
      }
    } catch (err) {
      console.log(`${s.name}: could not reach Meta (${err instanceof Error ? err.message : "?"}) — left as-is`);
    }
  }
  await p.$disconnect();
};
main();
