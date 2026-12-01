/**
 * Rotate the platform admin's email + password on a live database.
 * Usage (on the VPS, from /opt/shopflow): node scripts/rotate-admin.mjs <new-email> <new-password>
 * Updates the existing role=admin user, re-hashes with the app's scheme,
 * and kills their active sessions so the old credentials are fully dead.
 */
import { createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const [, , newEmail, newPassword] = process.argv;
if (!newEmail || !newPassword) {
  console.error("usage: node scripts/rotate-admin.mjs <new-email> <new-password>");
  process.exit(1);
}

const hashPassword = (pw) => createHash("sha256").update(`shopflow::${pw}`).digest("hex");

const prisma = new PrismaClient();
try {
  const admin = await prisma.user.findFirst({ where: { role: "admin" }, orderBy: { createdAt: "asc" } });
  if (!admin) throw new Error("no admin user found");

  const user = await prisma.user.update({
    where: { id: admin.id },
    data: { email: newEmail, passwordHash: hashPassword(newPassword), provider: "email" },
    select: { id: true, email: true, role: true },
  });
  const killed = await prisma.session.deleteMany({ where: { userId: admin.id } });
  console.log("rotated:", JSON.stringify(user), "| sessions killed:", killed.count);
} finally {
  await prisma.$disconnect();
}
