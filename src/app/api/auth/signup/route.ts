import { db } from "@/lib/db";
import { createSession, hashPassword, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const name = String(body?.name ?? "").trim();
  const password = String(body?.password ?? "");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return jsonError("Enter a valid email address.");
  if (password.length < 6) return jsonError("Password must be at least 6 characters.");

  const existing = await db.user.findUnique({ where: { email } });
  if (existing) return jsonError("An account with this email already exists — sign in instead.", 409);

  const user = await db.user.create({
    data: { email, name: name || email.split("@")[0], passwordHash: hashPassword(password), provider: "email" },
  });
  await createSession(user.id);
  return Response.json({ user: { id: user.id, email: user.email, name: user.name } });
}
