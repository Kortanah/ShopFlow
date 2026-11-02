import { db } from "@/lib/db";
import { formatMoney } from "@/lib/locale";
import { decryptSecret } from "@/lib/crypto";
import { callCustomLLM, presetById, type HistoryMessage, type Wire } from "@/lib/ai-providers";

// ── Types ───────────────────────────────────────────────────────────────────

export type FlowNode = {
  id: string;
  type: string; // trigger | agent | reply | knowledge | sheet_read | sheet_append | handoff | order
  position: { x: number; y: number };
  data: Record<string, unknown>;
};
export type FlowEdge = { id: string; source: string; target: string; label?: string };

export type ToolCallTrace = { name: string; args: Record<string, unknown>; result: string };

export type AgentRunResult = {
  reply: string;
  handoff: boolean;
  trace: {
    knowledge: string[];
    tools: ToolCallTrace[];
    model: string;
    rounds: number;
    latencyMs: number;
  };
};

const TONES: Record<string, string> = {
  warm: "Friendly and warm, like a beloved neighborhood shopkeeper. Keep replies short (1–3 sentences), light emoji use (0–2) is fine.",
  playful: "Playful and fun with a wink. Keep replies short (1–3 sentences).",
  concise: "Short and direct. No emojis. Answer exactly what was asked.",
  formal: "Polite and professional. No emojis.",
};

// ── Flow helpers ────────────────────────────────────────────────────────────

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Nodes reachable from the agent node (undirected) — these feed the agent. */
function connectedToAgent(nodes: FlowNode[], edges: FlowEdge[]) {
  const agent = nodes.find((n) => n.type === "agent");
  if (!agent) return new Set<string>();
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    adj.set(e.source, [...(adj.get(e.source) ?? []), e.target]);
    adj.set(e.target, [...(adj.get(e.target) ?? []), e.source]);
  }
  const seen = new Set<string>([agent.id]);
  const queue = [agent.id];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const next of adj.get(cur) ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

export function analyzeFlow(nodes: FlowNode[], edges: FlowEdge[]) {
  const connected = connectedToAgent(nodes, edges);
  const has = (type: string) =>
    nodes.some((n) => n.type === type && (n.type === "agent" || connected.has(n.id)));
  return {
    businessInfo: has("knowledge"),
    catalog: has("knowledge"),
    sheetRead: nodes.filter((n) => n.type === "sheet_read" && connected.has(n.id)),
    canOrder: has("order"),
    canHandoff: has("handoff"),
    canSheetAppend: has("sheet_append"),
    hasAgent: nodes.some((n) => n.type === "agent"),
  };
}

// ── AI model resolution (admin-controlled) ──────────────────────────────────

/**
 * Platform AI configuration. provider "built-in" uses the ShopFlow runtime;
 * anything else routes through the provider system (see lib/ai-providers):
 * pick a well-known provider or a custom server, wire format, base URL + key.
 */
export type AiSettings = {
  provider: string;
  wire: Wire | null;
  baseUrl: string;
  model: string;
  allowedModels: string[];
};

export const FALLBACK_AI_SETTINGS: AiSettings = {
  provider: "built-in",
  wire: null,
  baseUrl: "",
  model: "glm-4.6",
  allowedModels: ["glm-4.6", "glm-4.5", "glm-4.5-air", "glm-4.5-flash", "glm-4-32b-0414-128k"],
};

export async function getAiSettings(): Promise<AiSettings> {
  const row = await db.systemSetting.findUnique({ where: { key: "ai" } });
  if (!row) return FALLBACK_AI_SETTINGS;
  try {
    const parsed = JSON.parse(row.value) as Partial<AiSettings> & { defaultModel?: string };
    if (parsed.provider && parsed.provider !== "built-in") {
      const preset = presetById(parsed.provider);
      return {
        provider: parsed.provider,
        wire: (parsed.wire ?? preset.wire) as Wire | null,
        baseUrl: (parsed.baseUrl ?? preset.baseUrl).trim(),
        model: (parsed.model ?? parsed.defaultModel ?? preset.models[0] ?? "").trim(),
        allowedModels: Array.isArray(parsed.allowedModels) && parsed.allowedModels.length ? parsed.allowedModels : preset.models,
      };
    }
    return {
      provider: "built-in",
      wire: null,
      baseUrl: "",
      model: parsed.model ?? parsed.defaultModel ?? FALLBACK_AI_SETTINGS.model,
      allowedModels: Array.isArray(parsed.allowedModels) && parsed.allowedModels.length
        ? parsed.allowedModels
        : FALLBACK_AI_SETTINGS.allowedModels,
    };
  } catch {
    return FALLBACK_AI_SETTINGS;
  }
}

/** The shop's configured model — owners may only override within the built-in allow-list. */
async function resolveModel(profileModel: string | null | undefined, settings: AiSettings) {
  if (settings.provider !== "built-in") return settings.model;
  const wanted = (profileModel ?? "").trim();
  if (wanted && settings.allowedModels.includes(wanted)) return wanted;
  return settings.model;
}

// ── System prompt ───────────────────────────────────────────────────────────

async function buildSystemPrompt(shopId: string, opts: { isTest: boolean }) {
  const shop = await db.shop.findUnique({
    where: { id: shopId },
    include: { agentProfile: true, products: { where: { active: true }, orderBy: { sortOrder: "asc" } }, sheets: { include: { rows: true } }, flows: { where: { active: true } } },
  });
  if (!shop || !shop.agentProfile) return null;

  const profile = shop.agentProfile;
  const flow = shop.flows[0];
  const nodes = parseJson<FlowNode[]>(flow?.nodes, []);
  const edges = parseJson<FlowEdge[]>(flow?.edges, []);
  const caps = analyzeFlow(nodes, edges);

  const parts: string[] = [];
  parts.push(
    `You are the AI shopkeeper for "${shop.name}"${opts.isTest ? " (THIS IS A TEST CHAT — the shop owner is testing you; still answer as if you are the shop's assistant)" : ""}.`
  );
  parts.push(`Voice & style: ${TONES[profile.tone] ?? TONES.warm}`);
  parts.push(`Greeting style (do not repeat verbatim every time): "${profile.greeting}"`);
  parts.push(`Shop facts:\n${profile.businessFacts || "(no extra facts provided)"}`);

  const faq = parseJson<{ q: string; a: string }[]>(profile.faq, []);
  if (faq.length) {
    parts.push(`Frequently asked questions:\n${faq.map((f) => `Q: ${f.q}\nA: ${f.a}`).join("\n")}`);
  }

  if (caps.catalog && shop.products.length) {
    const money = (n: number) => formatMoney(n, shop.currency);
    parts.push(
      `Product catalog (name — price — stock):\n${shop.products
        .map((p) => `- ${p.name} — ${money(p.price)} — ${p.stock} in stock${p.description ? ` (${p.description})` : ""}`)
        .join("\n")}`
    );
  }

  if (caps.sheetRead.length && shop.sheets.length) {
    const target = shop.sheets.find((s) => s.name === (caps.sheetRead[0].data?.sheetName ?? s.name)) ?? shop.sheets[0];
    const cols = parseJson<string[]>(target.columns, []);
    const rows = target.rows
      .slice(0, 25)
      .map((r) => parseJson<string[]>(r.cells, []).join(" | "));
    parts.push(`Live sheet "${target.name}" (columns: ${cols.join(", ")}):\n${rows.join("\n")}`);
  }

  if (caps.canOrder) parts.push("You CAN take orders. When the customer clearly wants to buy, call the create_order tool with exact product names and quantities.");

  const tools: string[] = [];
  if (caps.canOrder) tools.push('create_order({"items":[{"name":"<catalog name>","qty":1}],"note":"optional"})');
  tools.push('check_stock({"query":"sourdough"})');
  if (caps.canSheetAppend) tools.push('append_sheet_row({"sheet_name":"<sheet name>","values":["a","b"]})');
  if (caps.canHandoff) tools.push('hand_off_to_owner({"reason":"<short reason>"})');

  parts.push(
    [
      `TOOLS: ${tools.join(" ; ")}.`,
      `To call a tool, output ONLY this marker on its own line: <<<TOOL{"tool":"<name>","args":{...}}TOOL>>>`,
      "You may output one or two tool calls, each on its own line. Anything outside tool markers is shown to the customer as your reply.",
      "After tool results arrive, write the customer-facing reply using the results. Never invent stock, prices or policies that are not in the data above.",
    ].join("\n")
  );

  parts.push(`Hand-off rules: ${profile.handoffRules}`);
  parts.push(
    caps.canHandoff
      ? 'When handing off, FIRST call hand_off_to_owner, then reply with a short sentence like "Let me get the owner for you." After hand-off you stay silent in this conversation.'
      : "If a question is outside your info, say you will check with the owner."
  );

  const settings = await getAiSettings();
  const model = await resolveModel(profile.modelName, settings);

  return { system: parts.join("\n\n"), caps, shop, profile, model, settings };
}

// ── Tool execution ──────────────────────────────────────────────────────────

type ToolContext = {
  shopId: string;
  conversationId: string;
  customerName: string;
  customerPhone: string;
  currency: string;
  caps: ReturnType<typeof analyzeFlow>;
};

async function executeTool(name: string, args: any, ctx: ToolContext): Promise<string> {
  switch (name) {
    case "check_stock": {
      const query = String(args?.query ?? "").toLowerCase();
      const products = await db.product.findMany({ where: { shopId: ctx.shopId, active: true } });
      const hits = products.filter((p) => p.name.toLowerCase().includes(query));
      const sheets = await db.sheet.findMany({ where: { shopId: ctx.shopId }, include: { rows: true } });
      const sheetLines: string[] = [];
      for (const s of sheets) {
        const cols = parseJson<string[]>(s.columns, []);
        for (const r of s.rows) {
          const cells = parseJson<string[]>(r.cells, []);
          if (cells.some((c) => c.toLowerCase().includes(query))) sheetLines.push(`${s.name}: ${cells.join(" | ")}`);
        }
      }
      if (!hits.length && !sheetLines.length) return `No stock information matches "${args?.query ?? ""}".`;
      return [
        ...hits.map((p) => `${p.name}: ${p.stock} in stock`),
        ...sheetLines,
      ].join("\n");
    }
    case "create_order": {
      if (!ctx.caps.canOrder) return "Tool unavailable: the flow does not connect a Create order node.";
      const items = Array.isArray(args?.items) ? args.items : [];
      const products = await db.product.findMany({ where: { shopId: ctx.shopId, active: true } });
      const resolved: { productId: string; name: string; qty: number; price: number }[] = [];
      const missing: string[] = [];
      for (const it of items) {
        const wanted = String(it?.name ?? "").toLowerCase();
        const qty = Math.max(1, Math.min(99, Number(it?.qty ?? 1) || 1));
        const p =
          products.find((x) => x.name.toLowerCase() === wanted) ??
          products.find((x) => x.name.toLowerCase().includes(wanted) && wanted.length > 2);
        if (p) resolved.push({ productId: p.id, name: p.name, qty, price: p.price });
        else missing.push(String(it?.name ?? "?"));
      }
      if (!resolved.length) return `Could not create order — no matching products${missing.length ? `: ${missing.join(", ")}` : ""}.`;
      const total = resolved.reduce((s, i) => s + i.price * i.qty, 0);
      const order = await db.order.create({
        data: {
          shopId: ctx.shopId,
          conversationId: ctx.conversationId,
          customerName: ctx.customerName,
          customerPhone: ctx.customerPhone,
          items: JSON.stringify(resolved),
          total: Math.round(total * 100) / 100,
          status: "new",
          source: "chat",
          note: args?.note ? String(args.note) : null,
        },
      });
      // decrement stock
      for (const r of resolved) {
        await db.product.updateMany({
          where: { id: r.productId },
          data: { stock: { decrement: r.qty } },
        });
      }
      return `Order created: #${order.id.slice(-6).toUpperCase()} — ${resolved
        .map((i) => `${i.qty}× ${i.name}`)
        .join(", ")} — total ${formatMoney(order.total, ctx.currency)}. Status: new.`;
    }
    case "append_sheet_row": {
      if (!ctx.caps.canSheetAppend) return "Tool unavailable: no Google Sheet add-row node connected.";
      const sheets = await db.sheet.findMany({ where: { shopId: ctx.shopId } });
      const wanted = String(args?.sheet_name ?? "").toLowerCase();
      const sheet = sheets.find((s) => s.name.toLowerCase().includes(wanted)) ?? sheets[0];
      if (!sheet) return "No sheet connected.";
      const values = Array.isArray(args?.values) ? args.values.map((v: unknown) => String(v)) : [];
      const last = await db.sheetRow.findFirst({ where: { sheetId: sheet.id }, orderBy: { rowIndex: "desc" } });
      await db.sheetRow.create({
        data: { sheetId: sheet.id, rowIndex: (last?.rowIndex ?? -1) + 1, cells: JSON.stringify(values) },
      });
      return `Appended row to sheet "${sheet.name}".`;
    }
    case "hand_off_to_owner": {
      await db.conversation.update({
        where: { id: ctx.conversationId },
        data: { status: "needs_owner", handoffReason: String(args?.reason ?? "Agent requested hand-off"), unreadForOwner: { increment: 1 } },
      });
      return "HANDOFF_DONE — the owner has been paged. Reply to the customer that you are getting the owner, then stop.";
    }
    default:
      return `Unknown tool: ${name}`;
  }
}

// ── LLM call ────────────────────────────────────────────────────────────────

type ChatMessage = { role: "assistant" | "user"; content: string };

async function callLLM(model: string, messages: ChatMessage[], settings: AiSettings): Promise<string> {
  if (settings.provider === "built-in") {
    const { default: ZAI } = await import("z-ai-web-dev-sdk");
    const zai = await ZAI.create();
    const completion = await zai.chat.completions.create({
      model: model as never,
      messages,
      thinking: { type: "disabled" },
    });
    return completion.choices[0]?.message?.content ?? "";
  }

  // External provider — the first message in `messages` carries the system prompt.
  const [systemMsg, ...history] = messages;
  const apiKey = (await decryptSecret(await getAiApiKey())) ?? "";
  const result = await callCustomLLM({
    wire: (settings.wire ?? "openai") as Wire,
    baseUrl: settings.baseUrl,
    apiKey,
    model,
    system: systemMsg?.content ?? "",
    history: history as HistoryMessage[],
  });
  if (!result.ok) throw new Error(result.error);
  return result.content;
}

async function getAiApiKey(): Promise<string | null> {
  const row = await db.systemSetting.findUnique({ where: { key: "ai" } });
  if (!row) return null;
  try {
    return (JSON.parse(row.value) as { apiKey?: string | null }).apiKey ?? null;
  } catch {
    return null;
  }
}

function extractToolCalls(text: string): { calls: { name: string; args: Record<string, unknown> }[]; remainder: string } {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const re = /<<<TOOL\s*(\{[\s\S]*?\})\s*TOOL>>>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    try {
      const parsed = JSON.parse(m[1]);
      if (parsed?.tool) calls.push({ name: String(parsed.tool), args: parsed.args ?? {} });
    } catch {
      /* ignore malformed */
    }
  }
  const remainder = text.replace(re, "").trim();
  return { calls, remainder };
}

// ── Main agent run ──────────────────────────────────────────────────────────

export async function runAgent(shopId: string, conversationId: string, opts: { isTest?: boolean } = {}): Promise<AgentRunResult> {
  const started = Date.now();
  const built = await buildSystemPrompt(shopId, { isTest: !!opts.isTest });
  if (!built) throw new Error("Agent profile missing");
  const { system, caps, shop, profile, model, settings } = built;

  const conversation = await db.conversation.findUnique({
    where: { id: conversationId },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  if (!conversation) throw new Error("Conversation not found");

  const history: ChatMessage[] = conversation.messages
    .filter((m) => m.role === "customer" || m.role === "agent" || m.role === "owner")
    .slice(-16)
    .map((m) => ({
      role: m.role === "customer" ? ("user" as const) : ("assistant" as const),
      content: m.role === "owner" ? `(the owner replied) ${m.content}` : m.content,
    }));

  const messages: ChatMessage[] = [{ role: "assistant", content: system }, ...history];

  const trace: ToolCallTrace[] = [];
  const knowledge: string[] = [];
  if (caps.businessInfo) knowledge.push("business_info");
  if (caps.catalog) knowledge.push("catalog");
  if (caps.sheetRead.length) knowledge.push("sheet_read");
  let handoff = false;
  let rounds = 0;
  let reply = "";

  const ctx: ToolContext = {
    shopId,
    conversationId,
    customerName: conversation.customerName,
    customerPhone: conversation.customerPhone,
    currency: shop.currency,
    caps,
  };

  for (let round = 0; round < 3; round++) {
    rounds = round + 1;
    let content = "";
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
    }

    const { calls, remainder } = extractToolCalls(content);
    if (!calls.length) {
      reply = remainder || content.trim();
      break;
    }

    // execute tools, feed results back
    const results: string[] = [];
    for (const c of calls) {
      let result: string;
      try {
        result = await executeTool(c.name, c.args, ctx);
      } catch (err) {
        result = `Tool error: ${err instanceof Error ? err.message : "failed"}`;
      }
      if (c.name === "hand_off_to_owner") handoff = true;
      trace.push({ name: c.name, args: c.args, result });
      results.push(`[${c.name}] ${result}`);
    }
    messages.push({ role: "assistant", content });
    messages.push({ role: "user", content: `TOOL RESULTS:\n${results.join("\n")}\n\nNow write your short customer-facing reply. Do not output any tool markers.` });

    // If the last round executed a handoff, do one more round max to phrase the reply.
    if (round === 2) reply = remainder || "Let me get the owner for you.";
  }

  if (!reply) reply = handoff ? "Let me get the owner for you." : "Got it — one moment.";

  return {
    reply,
    handoff,
    trace: { knowledge, tools: trace, model, rounds, latencyMs: Date.now() - started },
  };
}
