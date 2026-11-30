import { db } from "@/lib/db";
import { createSession, verifyPassword, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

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
  // The user-facing portal is for shop owners/staff only. Check comes AFTER the
  // password check so it never reveals which emails are admin accounts.
  if (user.role === "admin") {
    return jsonError("This is the shop-owner sign-in. Admin accounts sign in from the ShopFlow admin portal.", 403);
  }
  await createSession(user.id);
  return Response.json({ user: { id: user.id, email: user.email, name: user.name, role: user.role } });
}
