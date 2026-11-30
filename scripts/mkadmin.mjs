import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";
const db = new PrismaClient();
const email = "admin@shopflow.demo";
let user = await db.user.findUnique({ where: { email } });
if (!user) {
  user = await db.user.create({ data: { email, name: "Platform Admin", passwordHash: await hash("admin1234", 10), role: "admin", provider: "email" } });
}
console.log("admin ready:", user.id, user.role);
process.exit(0);
