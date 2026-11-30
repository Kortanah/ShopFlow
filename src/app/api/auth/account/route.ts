import { destroySession, getSessionUser, jsonError, trashUserAccount } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Delete account — the account (and the shops the user owns) move to the
 * platform TRASH. Nothing is destroyed: an admin can still see and restore it.
 * The session is destroyed immediately, so the user is signed out everywhere.
 */
export async function DELETE() {
  const user = await getSessionUser();
  if (!user) return jsonError("Sign in first.", 401);
  if (user.role === "admin") return jsonError("Admin accounts are managed by the platform owner.", 403);
  await trashUserAccount(user.id);
  await destroySession();
  return Response.json({ ok: true, trashed: true });
}
