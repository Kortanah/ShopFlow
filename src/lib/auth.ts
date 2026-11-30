import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { db, dbRaw } from "@/lib/db";

export const SESSION_COOKIE = "sf_session";
const SESSION_DAYS = 30;

export function hashPassword(pw: string) {
  return createHash("sha256").update(`shopflow::${pw}`).digest("hex");
}

export function verifyPassword(pw: string, hash: string | null) {
  if (!hash) return false;
  const a = Buffer.from(hashPassword(pw));
  const b = Buffer.from(hash);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.session.create({ data: { token, userId, expiresAt } });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
  return token;
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.session.deleteMany({ where: { token } });
    jar.delete(SESSION_COOKIE);
  }
}

export async function getSessionUser() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { token },
    include: { user: true },
  });
  if (!session || session.expiresAt < new Date()) return null;
  if (session.user.suspended) return null; // suspended accounts cannot hold sessions
  if (session.user.deletedAt) return null; // trashed accounts cannot hold sessions
  return session.user;
}

/** The user's first shop (v1: one owner, one shop). */
export async function getShopForUser(userId: string) {
  const membership = await db.shopMember.findFirst({
    where: { userId },
    include: { shop: { include: { agentProfile: true } } },
    orderBy: { createdAt: "asc" },
  });
  // trashed shops are invisible (the membership itself may also be trashed)
  if (!membership?.shop || membership.shop.deletedAt) return null;
  return membership.shop;
}

/**
 * Delete-account: the user is moved to the TRASH (never destroyed), along with
 * every shop they own, so an admin can still see and restore them.
 * Sessions are destroyed immediately — the account can no longer sign in.
 */
export async function trashUserAccount(userId: string) {
  const now = new Date();
  const memberships = await dbRaw.shopMember.findMany({
    where: { userId, role: "owner", deletedAt: null },
    select: { shopId: true },
  });
  for (const { shopId } of memberships) {
    // stamp shop + membership (children keep their rows for restoration)
    await dbRaw.shop.update({ where: { id: shopId }, data: { deletedAt: now } });
  }
  await dbRaw.shopMember.updateMany({ where: { userId }, data: { deletedAt: now } });
  await dbRaw.user.update({ where: { id: userId }, data: { deletedAt: now } });
  await dbRaw.session.deleteMany({ where: { userId } });
}

export type AuthContext = {
  user: { id: string; email: string; name: string | null };
  shop: NonNullable<Awaited<ReturnType<typeof getShopForUser>>>;
};

export async function requireUser() {
  const user = await getSessionUser();
  if (!user) return null;
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

/**
 * Strict developer-only guard for the hidden /admin area.
 * Every admin API route must call this — default deny, no exceptions.
 */
export async function requireAdmin() {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") return null;
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

/** Authenticated user that owns a shop — every shop API route scopes through this. */
export async function requireShopContext(): Promise<AuthContext | null> {
  const user = await getSessionUser();
  if (!user) return null;
  const shop = await getShopForUser(user.id);
  if (!shop) return null;
  return { user: { id: user.id, email: user.email, name: user.name }, shop };
}

export function jsonError(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}
