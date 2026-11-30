import { db } from "@/lib/db";
import { createSession, verifyPassword, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Admin-portal sign-in. Only platform admins may authenticate here; shop
 * accounts are refused so the two entry points stay strictly separate.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  const user = await db.user.findUnique({ where: { email } });
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return jsonError("Wrong email or password.", 401);
  }
  if (user.suspended) {
    return jsonError("This account has been suspended. Contact the ShopFlow team.", 403);
  }
  // Role check comes AFTER the password check so it never reveals which
  // emails are admin accounts to unauthenticated probes.
  if (user.role !== "admin") {
    return jsonError("This portal is for ShopFlow administrators. Shop owners sign in from the main site.", 403);
  }
  await createSession(user.id);
  return Response.json({ user: { id: user.id, email: user.email, name: user.name, role: user.role } });
}
