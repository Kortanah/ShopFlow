/**
 * One-time vault migration — encrypts every secret that was stored as
 * plaintext before the vault existed. Idempotent: values already carrying
 * the `enc.v1` prefix are left untouched, so it can be re-run safely.
 *
 * Run: bun scripts/encrypt-existing-secrets.ts
 */
import { PrismaClient } from "@prisma/client";
import { encryptSecret, isEncrypted } from "../src/lib/crypto";

const prisma = new PrismaClient();

const SHOP_SECRET_FIELDS = [
  "waAccessToken",
  "waAppSecret",
  "telegramBotToken",
  "whatsappVerifyToken",
  "telegramWebhookSecret",
] as const;

async function main() {
  const shops = await prisma.shop.findMany({ select: { id: true, waAccessToken: true, waAppSecret: true, telegramBotToken: true, whatsappVerifyToken: true, telegramWebhookSecret: true } });
  let shopUpdates = 0;
  for (const shop of shops) {
    const data: Record<string, string> = {};
    for (const field of SHOP_SECRET_FIELDS) {
      const value = shop[field];
      if (value && !isEncrypted(value)) {
        const enc = await encryptSecret(value);
        if (enc) data[field] = enc;
      }
    }
    if (Object.keys(data).length) {
      await prisma.shop.update({ where: { id: shop.id }, data });
      shopUpdates += 1;
      console.log(`shop ${shop.id}: encrypted ${Object.keys(data).join(", ")}`);
    }
  }

  // Platform-level secrets (SystemSettings JSON rows)
  let settingUpdates = 0;
  for (const key of ["meta"]) {
    const row = await prisma.systemSetting.findUnique({ where: { key } });
    if (!row) continue;
    try {
      const parsed = JSON.parse(row.value) as Record<string, unknown>;
      let changed = false;
      for (const [field, value] of Object.entries(parsed)) {
        if (typeof value === "string" && /secret|token/i.test(field) && value && !isEncrypted(value)) {
          const enc = await encryptSecret(value);
          if (enc) {
            parsed[field] = enc;
            changed = true;
          }
        }
      }
      if (changed) {
        await prisma.systemSetting.update({ where: { key }, data: { value: JSON.stringify(parsed) } });
        settingUpdates += 1;
        console.log(`systemSetting ${key}: encrypted secret fields`);
      }
    } catch {
      console.log(`systemSetting ${key}: not JSON — skipped`);
    }
  }

  console.log(`done — ${shopUpdates} shop(s) updated, ${settingUpdates} system setting(s) updated`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
