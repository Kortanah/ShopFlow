import { PrismaClient } from "@prisma/client";

/**
 * Soft delete / trash layer (one rule for the whole app):
 * every DELETE — from a user or an admin — moves the row to the trash
 * (`deletedAt` timestamp) instead of destroying it, so an admin can always
 * inspect and restore it. Reads and bulk updates automatically ignore trashed
 * rows, and single-row deletes stamp the trash instead of destroying data.
 *
 * `db`    — trash-aware client used by the entire app.
 * `dbRaw` — unfiltered client, ONLY for the admin trash endpoints
 *           (list trash, restore, purge forever).
 */

/** Models that carry a deletedAt column. */
export const SOFT_DELETE_MODELS = new Set([
  "User",
  "Shop",
  "ShopMember",
  "Product",
  "AgentProfile",
  "Flow",
  "Conversation",
  "Order",
  "GatewayConfig",
  "Sheet",
  "SheetRow",
]);

/** Map a model name to its delegate on any client (typed loosely on purpose). */
function delegate(client: PrismaClient, model: string) {
  return (client as unknown as Record<string, Record<string, (a?: unknown) => unknown>>)[model];
}

function withTrashFilter(args: Record<string, unknown> | undefined) {
  const a = { ...(args ?? {}) } as Record<string, unknown>;
  const where = { ...((a.where ?? {}) as Record<string, unknown>) };
  if (where.deletedAt === undefined) where.deletedAt = null;
  a.where = where;
  return a;
}

function makeClients() {
  const raw = new PrismaClient();
  const soft = raw.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const m = String(model ?? "");
          if (!SOFT_DELETE_MODELS.has(m)) return query(args);

          // Reads: hide trashed rows. findUnique must become findFirst so the
          // extra deletedAt filter is allowed in the where clause.
          if (operation === "findUnique") {
            return delegate(raw, m).findFirst(withTrashFilter(args as Record<string, unknown>));
          }
          if (
            operation === "findFirst" ||
            operation === "findMany" ||
            operation === "count" ||
            operation === "aggregate" ||
            operation === "groupBy"
          ) {
            return query(withTrashFilter(args as Record<string, unknown>));
          }

          // Deletes: stamp the trash instead of destroying the row.
          if (operation === "delete") {
            const a = (args ?? {}) as Record<string, unknown>;
            return delegate(raw, m).update({ where: a.where, data: { deletedAt: new Date() } });
          }
          if (operation === "deleteMany") {
            const a = withTrashFilter(args as Record<string, unknown>);
            return delegate(raw, m).updateMany({ where: a.where, data: { deletedAt: new Date() } });
          }

          // Bulk updates never touch trashed rows.
          if (operation === "updateMany") {
            return query(withTrashFilter(args as Record<string, unknown>));
          }

          return query(args);
        },
      },
    },
  });
  return { raw, soft: soft as unknown as PrismaClient };
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaRaw: PrismaClient | undefined;
};

const { raw, soft } = makeClients();

export const db = globalForPrisma.prisma ?? soft;
export const dbRaw = globalForPrisma.prismaRaw ?? raw;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
  globalForPrisma.prismaRaw = dbRaw;
}
