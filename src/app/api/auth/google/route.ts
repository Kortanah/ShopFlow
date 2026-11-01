import { db } from "@/lib/db";
import { createSession } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Demo "Continue with Google": in this sandbox there is no real Google OAuth app,
 * so this signs into a sandbox demo identity. Swap for NextAuth GoogleProvider in production.
 */
export async function POST() {
  const email = "amina.demo@gmail.com";
  let user = await db.user.findUnique({ where: { email } });
  if (!user) {
    user = await db.user.create({ data: { email, name: "Amina (Google demo)", provider: "google-demo" } });
  }
  await createSession(user.id);
  return Response.json({ user: { id: user.id, email: user.email, name: user.name } });
}
