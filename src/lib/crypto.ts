import crypto from "crypto";
import { promisify } from "util";
import { db } from "@/lib/db";

/**
 * ── Secret vault ────────────────────────────────────────────────────────────
 *
 * Every credential ShopFlow stores at rest (Meta access tokens, Meta app
 * secrets, Telegram bot tokens, webhook secrets, verify tokens) goes through
 * this module before it touches the database — the professional baseline:
 *
 *  1. AES-256-GCM (authenticated encryption) — ciphertext is tamper-proof;
 *     a wrong key or altered row fails decryption instead of returning junk.
 *  2. A fresh random 12-byte IV per value, so identical secrets never
 *     produce identical ciphertext.
 *  3. The data key never lives in the database: it is derived with scrypt
 *     from a deployment master secret (env `SHOPFLOW_ENCRYPTION_KEY`,
 *     falling back to `SESSION_SECRET`) plus a random per-deployment salt
 *     stored in SystemSettings. Rotating the env key invalidates old rows.
 *  4. Versioned ciphertext (`enc.v1:iv:tag:ciphertext`, base64url) so a
 *     future algorithm change can be rolled out without downtime: readers
 *     dispatch on the prefix, legacy plaintext still decrypts (passthrough)
 *     and is re-encrypted the next time the row is written.
 *  5. Secrets never travel back to browsers: API responses expose only
 *     boolean "is set" flags and a •••• last-4 mask.
 */

const PREFIX = "enc.v1";
const ALGO = "aes-256-gcm";
const IV_BYTES = 12;
const KEY_BYTES = 32;
const scrypt = promisify(crypto.scrypt) as (secret: string | Buffer, salt: string | Buffer, keylen: number) => Promise<Buffer>;

/** The deployment master secret — from the environment, with a loud dev fallback. */
function masterSecret(): { secret: string; fromEnv: boolean } {
  const dedicated = process.env.SHOPFLOW_ENCRYPTION_KEY?.trim();
  if (dedicated) return { secret: dedicated, fromEnv: true };
  const shared = process.env.SESSION_SECRET?.trim();
  if (shared) return { secret: shared, fromEnv: true };
  return { secret: "shopflow-dev-vault-key — set SHOPFLOW_ENCRYPTION_KEY in production", fromEnv: false };
}

let keyPromise: Promise<Buffer> | null = null;

/** Derive (and cache) the 32-byte data key: scrypt(master secret, per-deployment salt). */
async function dataKey(): Promise<Buffer> {
  if (!keyPromise) {
    keyPromise = (async () => {
      const { secret, fromEnv } = masterSecret();
      if (!fromEnv) {
        console.warn("[vault] SHOPFLOW_ENCRYPTION_KEY is not set — using the development key. Secrets are still encrypted, but set a real key for production.");
      }
      // Per-deployment random salt (not secret) — created once, stored server-side.
      let salt = "";
      const row = await db.systemSetting.findUnique({ where: { key: "crypto" } }).catch(() => null);
      if (row) {
        try {
          salt = String((JSON.parse(row.value) as { salt?: string }).salt ?? "");
        } catch {
          salt = "";
        }
      }
      if (!salt) {
        salt = crypto.randomBytes(16).toString("base64url");
        await db.systemSetting
          .upsert({ where: { key: "crypto" }, create: { key: "crypto", value: JSON.stringify({ salt }) }, update: {} })
          .catch(() => {});
      }
      return scrypt(secret, salt, KEY_BYTES);
    })();
  }
  return keyPromise;
}

export function isEncrypted(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(`${PREFIX}:`);
}

/** Encrypt a secret for storage. Empty input passes through untouched. */
export async function encryptSecret(plain: string | null | undefined): Promise<string | null | undefined> {
  if (plain == null || plain === "") return plain ?? null;
  const key = await dataKey();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(":");
}

/**
 * Decrypt a stored secret. Legacy plaintext (written before the vault existed)
 * passes through unchanged; rows that fail authentication (wrong key after a
 * rotation, tampered row) decrypt to null instead of garbage — callers treat
 * that as "credential unavailable" rather than crashing a webhook.
 */
export async function decryptSecret(stored: string | null | undefined): Promise<string | null> {
  if (stored == null) return null;
  if (stored === "") return "";
  if (!isEncrypted(stored)) return stored; // legacy plaintext, transparently supported
  try {
    const [, ivB64, tagB64, ctB64] = stored.split(":");
    if (!ivB64 || !tagB64 || !ctB64) return null;
    const decipher = crypto.createDecipheriv(ALGO, await dataKey(), Buffer.from(ivB64, "base64url"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ctB64, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    console.error("[vault] A stored secret failed to decrypt — the master key may have been rotated. Reconnect the affected integration.");
    return null;
  }
}

/** Read-modify-write: decrypt whatever is stored (legacy or v1) and return it encrypted. */
export async function reEncryptSecret(stored: string | null | undefined): Promise<string | null> {
  const plain = await decryptSecret(stored);
  if (!plain) return null;
  return (await encryptSecret(plain)) as string;
}

/** Owner-facing mask — never return a full secret to a browser. */
export function maskSecret(plain: string): string {
  return plain.length > 6 ? `••••${plain.slice(-4)}` : "••••";
}

/** What the admin panel shows about the vault itself. */
export async function vaultStatus(): Promise<{ active: boolean; keyFromEnv: boolean; algorithm: string }> {
  const { fromEnv } = masterSecret();
  return { active: true, keyFromEnv: fromEnv, algorithm: "AES-256-GCM" };
}
