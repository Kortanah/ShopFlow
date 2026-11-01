import { db } from "@/lib/db";
import { requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const flow = await db.flow.findFirst({ where: { shopId: ctx.shop.id, active: true } });
  if (!flow) return Response.json({ flow: null, nodes: [], edges: [] });
  return Response.json({
    flow: { id: flow.id, name: flow.name, active: flow.active },
    nodes: JSON.parse(flow.nodes),
    edges: JSON.parse(flow.edges),
  });
}

export async function PUT(req: Request) {
  const ctx = await requireShopContext();
  if (!ctx) return jsonError("Sign in first.", 401);
  const body = await req.json().catch(() => null);
  if (!Array.isArray(body?.nodes) || !Array.isArray(body?.edges)) return jsonError("nodes and edges arrays are required.");
  if (body.nodes.length > 40) return jsonError("Flow is too large (max 40 nodes).");

  const existing = await db.flow.findFirst({ where: { shopId: ctx.shop.id, active: true } });
  if (existing) {
    await db.flow.update({
      where: { id: existing.id },
      data: { nodes: JSON.stringify(body.nodes), edges: JSON.stringify(body.edges) },
    });
  } else {
    await db.flow.create({
      data: {
        shopId: ctx.shop.id,
        name: "Main flow",
        active: true,
        nodes: JSON.stringify(body.nodes),
        edges: JSON.stringify(body.edges),
      },
    });
  }
  return Response.json({ ok: true });
}
