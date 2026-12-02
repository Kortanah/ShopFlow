#!/usr/bin/env python3
"""Batch 9 server side: notify helper, notifications API, admin ledger API,
silent AI retries + admin error log, held ledger entries + release-aware balances,
order/withdrawal notifications."""
import sys

FAILS = []

def rep(path, old, new, count=1):
    with open(path) as fh:
        s = fh.read()
    n = s.count(old)
    if n != count:
        FAILS.append(f"{path}: anchor found {n}x (expected {count}): {old[:80]!r}")
        return
    s = s.replace(old, new)
    with open(path, "w") as fh:
        fh.write(s)
    print(f"ok  {path}: {old.strip().splitlines()[0][:58]!r}")

def wfile(path, content):
    with open(path, "w") as fh:
        fh.write(content)
    print(f"new {path}")

# ── notify helper ──
wfile("src/lib/notify.ts", '''import { db } from "@/lib/db";

export type NotificationKind = "order_placed" | "order_paid" | "withdrawal_requested" | "ai_error" | "payment_failed";

/**
 * Store an in-app notification for the bell (admins: audience "admin";
 * a shop's owners: audience "shop" + shopId). Best-effort — a notification
 * failure must never break the money or the chat.
 */
export async function notify(n: { audience: "admin" | "shop"; shopId?: string; kind: NotificationKind; title: string; body?: string; href?: string }) {
  try {
    await db.notification.create({
      data: {
        audience: n.audience,
        shopId: n.shopId ?? null,
        kind: n.kind,
        title: n.title.slice(0, 160),
        body: n.body?.slice(0, 500) ?? null,
        href: n.href ?? null,
      },
    });
  } catch (err) {
    console.error("[notify] could not store notification", err);
  }
}
''')

# ── callCustomLLM timeout option ──
rep("src/lib/ai-providers.ts", """export type CustomLLMOptions = {
  wire: Wire;
  baseUrl: string;
  apiKey: string;
  model: string;
  system: string;
  history: HistoryMessage[];
};""",
"""export type CustomLLMOptions = {
  wire: Wire;
  baseUrl: string;
  apiKey: string;
  model: string;
  system: string;
  history: HistoryMessage[];
  /** Per-call abort deadline — the agent pipeline retries with a shorter one. */
  timeoutMs?: number;
};""")

rep("src/lib/ai-providers.ts", """export async function callCustomLLM(opts: CustomLLMOptions): Promise<CustomLLMResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);""",
"""export async function callCustomLLM(opts: CustomLLMOptions): Promise<CustomLLMResult> {
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);""")

rep("src/lib/ai-providers.ts", '''    return { ok: false, error: msg.includes("abort") ? "The provider took longer than 60s — check the base URL / server." : `Could not reach the provider — ${msg}` };''',
'''    return { ok: false, error: msg.includes("abort") ? `The provider took longer than ${Math.round(timeoutMs / 1000)}s — check the base URL / server.` : `Could not reach the provider — ${msg}` };''')

# ── agent.ts: silent retries + admin error log ──
rep("src/lib/agent.ts", 'import { callCustomLLM, presetById, type HistoryMessage, type Wire } from "@/lib/ai-providers";',
      'import { callCustomLLM, presetById, type HistoryMessage, type Wire } from "@/lib/ai-providers";\nimport { notify } from "@/lib/notify";')

rep("src/lib/agent.ts", """async function callLLM(model: string, messages: ChatMessage[], settings: AiSettings): Promise<string> {
  // Every provider — the first message in `messages` carries the system prompt.
  const [systemMsg, ...history] = messages;
  const apiKey = (await decryptSecret(await getAiApiKey())) ?? "";
  const result = await callCustomLLM({
    wire: (settings.wire ?? "openai") as Wire,
    baseUrl: settings.baseUrl,
    apiKey,
    model,
    system: systemMsg?.content ?? "",
    history: history as HistoryMessage[],
  });""",
"""async function callLLM(model: string, messages: ChatMessage[], settings: AiSettings, timeoutMs = 60_000): Promise<string> {
  // Every provider — the first message in `messages` carries the system prompt.
  const [systemMsg, ...history] = messages;
  const apiKey = (await decryptSecret(await getAiApiKey())) ?? "";
  const result = await callCustomLLM({
    wire: (settings.wire ?? "openai") as Wire,
    baseUrl: settings.baseUrl,
    apiKey,
    model,
    system: systemMsg?.content ?? "",
    history: history as HistoryMessage[],
    timeoutMs,
  });""")

rep("src/lib/agent.ts", """    let content = "";
    for (let attempt = 0; attempt < 2 && !content; attempt++) {
      try {
        content = await callLLM(model, messages, settings);
      } catch (err) {
        console.error("[agent] LLM call failed", err);
      }
    }
    if (!content) {
      reply = "Sorry — I'm having trouble answering right now. Let me get the owner for you.";
      handoff = true;
      if (caps.canHandoff) {
        await executeTool("hand_off_to_owner", { reason: "Agent error — LLM unavailable" }, ctx);
      }
      break;
    }""",
"""    let content = "";
    let lastError = "";
    // Silent retries — the customer only ever sees "typing…", never an attempt count.
    for (let attempt = 0; attempt < 5 && !content; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, Math.min(700 * attempt, 2500)));
      try {
        content = await callLLM(model, messages, settings, 30_000);
      } catch (err) {
        lastError = err instanceof Error ? err.message : "unknown error";
        console.error(`[agent] LLM attempt ${attempt + 1}/5 failed: ${lastError}`);
      }
    }
    if (!content) {
      reply = "Sorry — I'm having a little trouble right now. Let me get the owner to help you.";
      handoff = true;
      if (caps.canHandoff) {
        await executeTool("hand_off_to_owner", { reason: "Agent error — LLM unavailable" }, ctx);
      }
      // Log the real failure to the admin side — the customer never sees it.
      if (!opts.isTest) {
        await notify({
          audience: "admin",
          kind: "ai_error",
          title: `AI could not reply — ${shop.name}`,
          body: `Customer ${conversation.customerName}: every retry failed — ${lastError}`,
          href: "/admin",
        });
      }
      break;
    }""")

# ── pay.ts: held entries + notifications at the confirmation chokepoint ──
rep("src/lib/pay.ts", 'import { isCollectable, PROVIDER_LABEL, type CollectableProvider } from "@/lib/collectors";',
      'import { isCollectable, PROVIDER_LABEL, type CollectableProvider } from "@/lib/collectors";\nimport { notify } from "@/lib/notify";')

rep("src/lib/pay.ts", """      select: { id: true, shopId: true, total: true, paymentStatus: true, paymentMethod: true, paystackRef: true, shop: { select: { usePlatformPayments: true, currency: true } } },""",
"""      select: { id: true, shopId: true, total: true, paymentStatus: true, paymentMethod: true, paystackRef: true, shop: { select: { name: true, slug: true, usePlatformPayments: true, currency: true } } },""")

rep("src/lib/pay.ts", """    if (order.paymentStatus === "paid") return { paid: true, scope: order.paymentMethod?.endsWith(":platform") ? "platform" : "shop" };""",
"""    if (order.paymentStatus === "paid") return { paid: true, scope: order.paymentMethod?.endsWith(":platform") ? "platform" : "shop" };""")

rep("src/lib/pay.ts", """export async function fulfillPaidOrder(orderId: string, paidAt: Date): Promise<{ paid: boolean; scope: "platform" | "shop" | null }> {
  return db.$transaction(async (tx) => {""",
"""export async function fulfillPaidOrder(orderId: string, paidAt: Date): Promise<{ paid: boolean; scope: "platform" | "shop" | null }> {
  const result = await db.$transaction(async (tx) => {""")

rep("src/lib/pay.ts", """      await tx.ledgerEntry.createMany({
        data: [
          { shopId: order.shopId, orderId: order.id, type: "sale", amount: order.total, currency: order.shop.currency, note: `Order ${order.id.slice(-6).toUpperCase()} paid via ${providerLabel}` },
          ...(fee > 0 ? [{ shopId: order.shopId, orderId: order.id, type: "fee", amount: -fee, currency: order.shop.currency, note: `Platform fee ${active?.feePercent}%` }] : []),
        ],
      });
    }
    return { paid: true, scope: platformCollected ? "platform" : "shop" };
  });
}""",
"""      await tx.ledgerEntry.createMany({
        // held until an admin releases them — the shop can then withdraw
        data: [
          { shopId: order.shopId, orderId: order.id, type: "sale", status: "pending", amount: order.total, currency: order.shop.currency, note: `Order ${order.id.slice(-6).toUpperCase()} paid via ${providerLabel}` },
          ...(fee > 0 ? [{ shopId: order.shopId, orderId: order.id, type: "fee", status: "pending", amount: -fee, currency: order.shop.currency, note: `Platform fee ${active?.feePercent}%` }] : []),
        ],
      });
    }
    return {
      paid: true,
      scope: platformCollected ? "platform" : "shop",
      shopId: order.shopId,
      shopName: order.shop.name,
      currency: order.shop.currency,
      total: order.total,
      ref: order.id.slice(-6).toUpperCase(),
      providerLabel,
    };
  });

  if (result.paid && result.ref) {
    // best-effort notifications (outside the money transaction)
    await notify({
      audience: "shop",
      shopId: result.shopId,
      kind: "order_paid",
      title: `Paid order #${result.ref} — ${result.currency} ${result.total.toFixed(2)}`,
      body: `Payment received via ${result.providerLabel}.${result.scope === "platform" ? " The money is on your balance once the platform releases it." : ""}`,
      href: "/app/orders",
    });
    if (result.scope === "platform") {
      await notify({
        audience: "admin",
        kind: "order_paid",
        title: `${result.shopName} — paid order #${result.ref} (${result.currency} ${result.total.toFixed(2)})`,
        body: "Money arrived in the platform's gateway account. The shop's share (minus the fee) is on hold until you release it in the Ledger.",
        href: "/admin",
      });
    }
  }
  return { paid: result.paid, scope: result.scope };
}""")

# ── order route: notify the owner on pay-on-delivery orders ──
rep("src/app/api/public/shop/[slug]/order/route.ts", """  // ── remember the customer (name + latest address) for next time ──""",
"""  // new pay-on-delivery order — tell the shop (paid orders notify when the payment confirms)
  if (paymentMethod === "on_delivery") {
    const { notify } = await import("@/lib/notify");
    await notify({
      audience: "shop",
      shopId: shop.id,
      kind: "order_placed",
      title: `New order #${result.id.slice(-6).toUpperCase()} — ${shop.currency} ${result.total.toFixed(2)} (pay on delivery)`,
      body: `${customerName || "A customer"} placed an order and will pay when it arrives.`,
      href: "/app/orders",
    });
  }

  // ── remember the customer (name + latest address) for next time ──""")

# ── withdrawals: admin notification + only released money is withdrawable ──
rep("src/app/api/shop/withdrawals/route.ts", """  const [entries, withdrawals] = await Promise.all([
    db.ledgerEntry.aggregate({ where: { shopId: ctx.shop.id }, _sum: { amount: true } }),
    db.withdrawal.aggregate({ where: { shopId: ctx.shop.id, status: "pending" }, _sum: { amount: true } }),
  ]);""",
"""  const [entries, withdrawals] = await Promise.all([
    // only money the admin has released counts toward what can be withdrawn
    db.ledgerEntry.aggregate({ where: { shopId: ctx.shop.id, status: "available" }, _sum: { amount: true } }),
    db.withdrawal.aggregate({ where: { shopId: ctx.shop.id, status: "pending" }, _sum: { amount: true } }),
  ]);""")

rep("src/app/api/shop/withdrawals/route.ts", """  const [withdrawal] = await Promise.all([
    db.withdrawal.create({
      data: { shopId: ctx.shop.id, amount, currency: shop.currency, status: "pending", details: JSON.stringify(details) },
    }),""",
"""  await notify({ audience: "admin", kind: "withdrawal_requested", title: `${shop.name} requested a withdrawal — ${shop.currency} ${amount.toFixed(2)}`, body: "Review it in the Payouts tab.", href: "/admin" });

  const [withdrawal] = await Promise.all([
    db.withdrawal.create({
      data: { shopId: ctx.shop.id, amount, currency: shop.currency, status: "pending", details: JSON.stringify(details) },
    }),""")

# withdraw route imports notify
rep("src/app/api/shop/withdrawals/route.ts", 'import { requireShopContext, jsonError } from "@/lib/auth";',
      'import { requireShopContext, jsonError } from "@/lib/auth";\nimport { notify } from "@/lib/notify";')

# ── earnings route: available vs held ──
rep("src/app/api/shop/earnings/route.ts", """  const salesGross = entries.filter((e) => e.type === "sale").reduce((s, e) => s + e.amount, 0);
  const fees = -entries.filter((e) => e.type === "fee").reduce((s, e) => s + e.amount, 0);
  const paidOut = -entries.filter((e) => e.type === "payout").reduce((s, e) => s + e.amount, 0);
  const pending = withdrawals.filter((w) => w.status === "pending").reduce((s, w) => s + w.amount, 0);
  const available = Math.max(0, Math.round((salesGross - fees - paidOut - pending) * 100) / 100);""",
"""  const salesGross = entries.filter((e) => e.type === "sale").reduce((s, e) => s + e.amount, 0);
  const fees = -entries.filter((e) => e.type === "fee").reduce((s, e) => s + e.amount, 0);
  const paidOut = -entries.filter((e) => e.type === "payout").reduce((s, e) => s + e.amount, 0);
  const pending = withdrawals.filter((w) => w.status === "pending").reduce((s, w) => s + w.amount, 0);
  // money the admin hasn't released yet — on the balance, but not withdrawable
  const onHold = entries.filter((e) => e.status === "pending").reduce((s, e) => s + e.amount, 0);
  const available = Math.max(0, Math.round((salesGross - fees - paidOut - pending - onHold) * 100) / 100);""")

rep("src/app/api/shop/earnings/route.ts", """    totals: { salesGross: Math.round(salesGross * 100) / 100, fees: Math.round(fees * 100) / 100, paidOut: Math.round(paidOut * 100) / 100, pending: Math.round(pending * 100) / 100, available },
    entries: entries.map((e) => ({ id: e.id, type: e.type, amount: e.amount, currency: e.currency, note: e.note, createdAt: e.createdAt })),""",
"""    totals: { salesGross: Math.round(salesGross * 100) / 100, fees: Math.round(fees * 100) / 100, paidOut: Math.round(paidOut * 100) / 100, pending: Math.round(pending * 100) / 100, onHold: Math.round(onHold * 100) / 100, available },
    entries: entries.map((e) => ({ id: e.id, type: e.type, status: e.status, amount: e.amount, currency: e.currency, note: e.note, createdAt: e.createdAt })),""")

# ── admin payouts route: release-aware balances ──
rep("src/app/api/admin/payouts/route.ts", '    db.ledgerEntry.groupBy({ by: ["shopId", "type"], _sum: { amount: true } }),',
      '    db.ledgerEntry.groupBy({ by: ["shopId", "type", "status"], _sum: { amount: true } }),')

rep("src/app/api/admin/payouts/route.ts", """  const perShop = shops.map((s) => {
    const types = Object.fromEntries(entries.filter((e) => e.shopId === s.id).map((e) => [e.type, e._sum.amount ?? 0]));
    const balance = (types.sale ?? 0) + (types.fee ?? 0) + (types.payout ?? 0) + (types.adjustment ?? 0);
    const pending = withdrawals.filter((w) => w.shopId === s.id && w.status === "pending").reduce((sum, w) => sum + w.amount, 0);
    return {
      id: s.id,
      name: s.name,
      slug: s.slug,
      currency: s.currency,
      usePlatformPayments: s.usePlatformPayments,
      salesGross: Math.round((types.sale ?? 0) * 100) / 100,
      fees: Math.round(-(types.fee ?? 0) * 100) / 100,
      balance: Math.round(balance * 100) / 100,
      pending: Math.round(pending * 100) / 100,
      owed: Math.round((balance - pending) * 100) / 100,
    };
  });""",
"""  const perShop = shops.map((s) => {
    const rows = entries.filter((e) => e.shopId === s.id);
    const sum = (type: string, status?: string) =>
      rows.filter((e) => e.type === type && (!status || e.status === status)).reduce((acc, e) => acc + (e._sum.amount ?? 0), 0);
    const allWith = (status: string) => rows.filter((e) => e.status === status).reduce((acc, e) => acc + (e._sum.amount ?? 0), 0);
    const balance = sum("sale") + sum("fee") + sum("payout") + sum("adjustment");
    const onHold = sum("sale", "pending") + sum("fee", "pending");
    const pending = withdrawals.filter((w) => w.shopId === s.id && w.status === "pending").reduce((acc, w) => acc + w.amount, 0);
    return {
      id: s.id,
      name: s.name,
      slug: s.slug,
      currency: s.currency,
      usePlatformPayments: s.usePlatformPayments,
      salesGross: Math.round(sum("sale") * 100) / 100,
      fees: Math.round(-sum("fee") * 100) / 100,
      balance: Math.round(balance * 100) / 100,
      onHold: Math.round(onHold * 100) / 100,
      pending: Math.round(pending * 100) / 100,
      // only money the admin has released (minus queued withdrawals) can go out
      owed: Math.round((allWith("available") - pending) * 100) / 100,
    };
  });""")

# ── admin ledger API (new) ──
wfile("src/app/api/admin/ledger/route.ts", '''import { db } from "@/lib/db";
import { requireAdmin, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The platform's transaction ledger — every entry: money in from customers,
 * platform fees kept, payouts sent out, and what's on hold awaiting release.
 */
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);

  const entries = await db.ledgerEntry.findMany({
    orderBy: { createdAt: "desc" },
    take: 300,
    include: { shop: { select: { name: true, slug: true } } },
  });

  return Response.json({
    summary: {
      totalIn: r2(entries.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0)),
      totalOut: r2(entries.filter((e) => e.amount < 0).reduce((s, e) => s - e.amount, 0)),
      fees: r2(-entries.filter((e) => e.type === "fee").reduce((s, e) => s + e.amount, 0)),
      held: r2(entries.filter((e) => e.status === "pending").reduce((s, e) => s + e.amount, 0)),
    },
    entries: entries.map((e) => ({
      id: e.id,
      type: e.type,
      status: e.status,
      amount: e.amount,
      currency: e.currency,
      note: e.note,
      orderId: e.orderId,
      createdAt: e.createdAt,
      shop: { name: e.shop.name, slug: e.shop.slug },
    })),
  });
}

/** Release held entries — the shop can then withdraw that money. */
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const body = await req.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? (body.ids as unknown[]).map((v) => String(v)).filter(Boolean) : [];
  if (!ids.length) return jsonError("Pick at least one ledger entry to release.");

  const res = await db.ledgerEntry.updateMany({ where: { id: { in: ids }, status: "pending" }, data: { status: "available" } });
  return Response.json({ ok: true, released: res.count });
}
''')

# ── notifications API (new) ──
wfile("src/app/api/notifications/route.ts", '''import { db } from "@/lib/db";
import { requireAdmin, requireShopContext, jsonError } from "@/lib/auth";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/** Bell feed: platform admins see admin notifications, shop users see their shop's. */
async function scopeFor() {
  const admin = await requireAdmin();
  if (admin) return { audience: "admin" };
  const ctx = await requireShopContext();
  if (!ctx) return null;
  return { audience: "shop", shopId: ctx.shop.id };
}

export async function GET() {
  const where = await scopeFor();
  if (!where) return jsonError("Sign in first.", 401);
  const [items, unread] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: 20 }),
    db.notification.count({ where: { ...where, readAt: null } }),
  ]);
  return Response.json({
    unread,
    items: items.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, href: n.href, read: Boolean(n.readAt), createdAt: n.createdAt })),
  });
}

/** Mark everything visible to this viewer as read. */
export async function POST() {
  const where = await scopeFor();
  if (!where) return jsonError("Sign in first.", 401);
  await db.notification.updateMany({ where: { ...where, readAt: null }, data: { readAt: new Date() } });
  return Response.json({ ok: true });
}
''')

if FAILS:
    print("\nFAILED anchors:")
    for f in FAILS:
        print(" -", f)
    sys.exit(1)
print("script A done")
