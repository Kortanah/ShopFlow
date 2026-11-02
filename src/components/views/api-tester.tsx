"use client";

import { useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  CheckCircle2,
  FlaskConical,
  Loader2,
  Play,
  RotateCcw,
  ShieldCheck,
  TriangleAlert,
  XCircle,
} from "lucide-react";

/** One testable API call. `safe` ones run together from "Run all safe checks". */
export type ApiCheck = {
  id: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  note: string;
  /** JSON body template (string) for write methods. */
  body?: string;
  /** Expected status — defaults to any 2xx. Set for intentional guard checks (401/404). */
  expect?: number;
  safe?: boolean;
};

export type ApiGroup = { title: string; checks: ApiCheck[] };

type RunResult = { status: number; ms: number; ok: boolean; body: string };

const METHOD_STYLES: Record<ApiCheck["method"], string> = {
  GET: "bg-canopy/10 text-canopy",
  POST: "bg-marigold/20 text-marigold-foreground",
  PUT: "bg-marigold/20 text-marigold-foreground",
  PATCH: "bg-marigold/20 text-marigold-foreground",
  DELETE: "bg-red-500/15 text-red-600 dark:text-red-400",
};

async function fire(check: { method: string; path: string; body?: string }): Promise<RunResult> {
  const started = performance.now();
  let parsedBody: unknown;
  if (check.body && check.body.trim()) {
    parsedBody = JSON.parse(check.body); // throws → caught by caller
  }
  const res = await fetch(check.path, {
    method: check.method,
    headers: parsedBody !== undefined ? { "content-type": "application/json" } : undefined,
    body: parsedBody !== undefined ? JSON.stringify(parsedBody) : undefined,
    credentials: "same-origin",
  });
  const ms = Math.round(performance.now() - started);
  const text = await res.text();
  let pretty = text;
  try {
    pretty = JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    /* keep raw text */
  }
  return { status: res.status, ms, ok: false, body: pretty.slice(0, 40_000) };
}

export function ApiTester({ groups }: { groups: ApiGroup[] }) {
  const allChecks = useMemo(() => groups.flatMap((g) => g.checks), [groups]);
  const safeChecks = useMemo(() => allChecks.filter((c) => c.safe), [allChecks]);

  const [selectedId, setSelectedId] = useState(allChecks[0]?.id ?? "");
  const [method, setMethod] = useState<ApiCheck["method"]>(allChecks[0]?.method ?? "GET");
  const [path, setPath] = useState(allChecks[0]?.path ?? "/api");
  const [body, setBody] = useState(allChecks[0]?.body ?? "");
  const [results, setResults] = useState<Record<string, RunResult>>({});
  const [busy, setBusy] = useState<string | null>(null); // check id | "__all__"
  const [openResponse, setOpenResponse] = useState<string | null>(null);

  const selected = allChecks.find((c) => c.id === selectedId);

  const pick = useCallback((c: ApiCheck) => {
    setSelectedId(c.id);
    setMethod(c.method);
    setPath(c.path);
    setBody(c.body ?? "");
    // re-open the stored response when this endpoint already ran
    if (results[c.id]) setOpenResponse(c.id);
  }, [results]);

  const isOk = (check: ApiCheck, r: RunResult) => (check.expect ? r.status === check.expect : r.status >= 200 && r.status < 300);

  const runOne = useCallback(
    async (check: ApiCheck, override?: { method?: string; path?: string; body?: string }) => {
      setBusy(check.id);
      try {
        const r = await fire({ method: override?.method ?? check.method, path: override?.path ?? check.path, body: override?.body ?? check.body });
        const withOk = { ...r, ok: isOk(check, r) };
        setResults((prev) => ({ ...prev, [check.id]: withOk }));
        setOpenResponse(check.id);
        if (withOk.ok) toast.success(`${check.method} ${check.path} → ${withOk.status} (${withOk.ms}ms)`);
        else toast.error(`${check.method} ${check.path} → ${withOk.status}${check.expect ? ` (expected ${check.expect})` : ""}`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Request failed");
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  const runAllSafe = useCallback(async () => {
    setBusy("__all__");
    let passed = 0;
    const failed: string[] = [];
    for (const check of safeChecks) {
      try {
        const r = await fire(check);
        const withOk = { ...r, ok: isOk(check, r) };
        setResults((prev) => ({ ...prev, [check.id]: withOk }));
        if (withOk.ok) passed += 1;
        else failed.push(`${check.method} ${check.path} (${r.status})`);
      } catch (e) {
        failed.push(`${check.method} ${check.path} (${e instanceof Error ? e.message : "error"})`);
      }
    }
    setBusy(null);
    if (failed.length === 0) toast.success(`All ${passed} checks passed — platform is healthy ✅`);
    else toast.error(`${failed.length} of ${safeChecks.length} checks failed: ${failed.join(", ")}`);
  }, [safeChecks]);

  const passedCount = allChecks.filter((c) => results[c.id]?.ok).length;
  const ranCount = Object.keys(results).length;

  return (
    <div className="space-y-5">
      {/* Summary bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border-2 bg-card p-4 shadow-chunky">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-canopy/10 text-canopy">
          <FlaskConical className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-heading font-bold">API test bench</p>
          <p className="text-xs text-muted-foreground">
            {ranCount === 0
              ? "Fire real requests with your current session and inspect the raw JSON."
              : `${passedCount}/${ranCount} checks passing · ${safeChecks.length} safe checks available`}
          </p>
        </div>
        <Button className="gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={runAllSafe} disabled={busy !== null}>
          {busy === "__all__" ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
          Run all safe checks
        </Button>
        {ranCount > 0 && (
          <Button variant="outline" size="sm" className="gap-2 bg-card" onClick={() => setResults({})}>
            <RotateCcw className="size-3.5" /> Clear
          </Button>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        {/* Catalog */}
        <div className="min-w-0 space-y-4">
          {groups.map((group) => (
            <div key={group.title} className="rounded-2xl border-2 bg-card p-3 shadow-chunky">
              <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">{group.title}</p>
              <div className="space-y-1">
                {group.checks.map((check) => {
                  const r = results[check.id];
                  const active = check.id === selectedId;
                  return (
                    <button
                      key={check.id}
                      onClick={() => pick(check)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors",
                        active ? "bg-canopy/10 ring-1 ring-canopy/40" : "hover:bg-muted",
                      )}
                    >
                      <span className={cn("shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold", METHOD_STYLES[check.method])}>
                        {check.method}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-mono text-xs">{check.path}</span>
                      {busy === check.id ? (
                        <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
                      ) : r ? (
                        r.ok ? (
                          <CheckCircle2 className="size-4 shrink-0 text-canopy" />
                        ) : (
                          <XCircle className="size-4 shrink-0 text-red-500" />
                        )
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Request + response */}
        <div className="min-w-0 space-y-4">
          <div className="rounded-2xl border-2 bg-card p-4 shadow-chunky">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as ApiCheck["method"])}
                aria-label="HTTP method"
                className="rounded-lg border bg-background px-2 py-1.5 font-mono text-xs font-bold"
              >
                {(["GET", "POST", "PUT", "PATCH", "DELETE"] as const).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <Input
                value={path}
                onChange={(e) => setPath(e.target.value)}
                placeholder="/api/…"
                aria-label="Request path"
                className="min-w-40 flex-1 font-mono text-xs"
              />
              <Button
                className="gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90"
                disabled={busy !== null}
                onClick={() => {
                  if (selected && method === selected.method && path === selected.path && (body || "") === (selected.body ?? "")) {
                    void runOne(selected);
                  } else {
                    // custom request — no catalog expectation, pass on any 2xx
                    void runOne({ id: "__custom__", method, path, body: body || undefined, note: "Custom request" } as ApiCheck);
                  }
                }}
              >
                {busy !== null && busy !== "__all__" ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
                Send
              </Button>
            </div>
            {selected && (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                {selected.expect ? (
                  <Badge variant="outline" className="shrink-0 gap-1 rounded-full bg-canopy/10 px-2 py-0.5 text-[10px] font-bold text-canopy">
                    <ShieldCheck className="size-3" /> expects {selected.expect}
                  </Badge>
                ) : method !== "GET" ? (
                  <Badge variant="outline" className="shrink-0 gap-1 rounded-full bg-marigold/20 px-2 py-0.5 text-[10px] font-bold text-marigold-foreground">
                    <TriangleAlert className="size-3" /> changes data
                  </Badge>
                ) : null}
                {selected.note}
              </p>
            )}
            {method !== "GET" && (
              <Textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder='{"key": "value"}'
                aria-label="JSON request body"
                className="mt-2 min-h-24 font-mono text-xs"
              />
            )}
          </div>

          {openResponse && results[openResponse] ? (
            <div className="overflow-hidden rounded-2xl border-2 bg-card shadow-chunky">
              <div className="flex flex-wrap items-center gap-2 border-b bg-sidebar px-4 py-2.5">
                <Badge
                  className={cn(
                    "gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold text-white",
                    results[openResponse].ok ? "bg-canopy" : "bg-red-500",
                  )}
                >
                  {results[openResponse].status}
                </Badge>
                <span className="text-xs text-muted-foreground">{results[openResponse].ms} ms</span>
                <span className="text-xs text-muted-foreground">·</span>
                <span className="truncate font-mono text-xs text-muted-foreground">
                  {results[openResponse].ok ? "matches expectation" : "unexpected result"}
                </span>
              </div>
              <pre className="max-h-[420px] overflow-auto bg-background p-4 font-mono text-xs leading-relaxed">{results[openResponse].body}</pre>
            </div>
          ) : (
            <div className="rounded-2xl border-2 border-dashed bg-card/50 p-8 text-center">
              <FlaskConical className="mx-auto size-8 text-muted-foreground/50" />
              <p className="mt-3 text-sm font-medium">No response yet</p>
              <p className="mt-1 text-xs text-muted-foreground">Pick an endpoint and hit Send — or run all safe checks at once.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────── Catalogs ─────────────────────────── */

/** Owner-scope catalog — mounted inside the owner app where the session owns a shop. */
export const USER_API_GROUPS: ApiGroup[] = [
  {
    title: "Session",
    checks: [
      { id: "me", method: "GET", path: "/api/auth/me", note: "Who am I signed in as?", safe: true },
    ],
  },
  {
    title: "Shop data",
    checks: [
      { id: "dashboard", method: "GET", path: "/api/dashboard", note: "Live stats plus recent chats and orders.", safe: true },
      { id: "shop", method: "GET", path: "/api/shop", note: "Your shop record — bot tokens and secrets are stripped server-side.", safe: true },
      { id: "products", method: "GET", path: "/api/products", note: "Catalog items.", safe: true },
      { id: "orders", method: "GET", path: "/api/orders", note: "Orders taken by the agent or you.", safe: true },
      { id: "conversations", method: "GET", path: "/api/conversations", note: "Customer chats across WhatsApp and Telegram.", safe: true },
    ],
  },
  {
    title: "Agent",
    checks: [
      { id: "agent-profile", method: "GET", path: "/api/agent-profile", note: "The agent's brain — facts, FAQ and rules.", safe: true },
      {
        id: "agent-test-chat",
        method: "POST",
        path: "/api/agent/test-chat",
        note: "Sends one real message through the agent pipeline.",
        body: '{ "text": "Hello from the API test bench — are you working?" }',
      },
      { id: "agent-test-clean", method: "DELETE", path: "/api/agent/test-chat", note: "Clears the test conversation afterwards." },
    ],
  },
  {
    title: "Integrations & flow",
    checks: [
      { id: "integrations", method: "GET", path: "/api/integrations", note: "WhatsApp / Telegram connection state.", safe: true },
      { id: "wa-oauth-status", method: "GET", path: "/api/integrations/whatsapp/oauth/status", note: "One-tap Embedded Signup availability.", safe: true },
      { id: "sheets", method: "GET", path: "/api/sheets", note: "Google Sheets link status.", safe: true },
      { id: "flow", method: "GET", path: "/api/flow", note: "Your flow canvas graph.", safe: true },
    ],
  },
  {
    title: "Guard checks — these SHOULD fail",
    checks: [
      {
        id: "guard-admin-overview",
        method: "GET",
        path: "/api/admin/overview",
        note: "Admin APIs answer 404 to non-admins — proves the admin area is hidden from owners.",
        expect: 404,
        safe: true,
      },
    ],
  },
];

/** Admin-scope catalog — mounted inside the admin console. */
export const ADMIN_API_GROUPS: ApiGroup[] = [
  {
    title: "Session",
    checks: [
      { id: "me", method: "GET", path: "/api/auth/me", note: "Who am I signed in as?", safe: true },
    ],
  },
  {
    title: "Platform reads",
    checks: [
      { id: "overview", method: "GET", path: "/api/admin/overview", note: "Platform-wide stats, newest users and shops.", safe: true },
      { id: "users", method: "GET", path: "/api/admin/users?q=", note: "User directory with role search.", safe: true },
      { id: "shops", method: "GET", path: "/api/admin/shops", note: "Every shop on the platform.", safe: true },
      { id: "settings", method: "GET", path: "/api/admin/settings", note: "AI model config, Meta app config and vault status — secrets masked.", safe: true },
      { id: "events", method: "GET", path: "/api/admin/events", note: "Webhook event log.", safe: true },
    ],
  },
  {
    title: "Public (no sign-in needed)",
    checks: [
      { id: "public-shop", method: "GET", path: "/api/public/shop/marigold-market", note: "The demo mini-shop payload as customers see it.", safe: true },
      { id: "public-subdomain", method: "GET", path: "/api/public/subdomain?slug=marigold-market", note: "Subdomain availability check.", safe: true },
    ],
  },
  {
    title: "Guard checks — these SHOULD fail",
    checks: [
      {
        id: "guard-dashboard",
        method: "GET",
        path: "/api/dashboard",
        note: "Owner APIs need a shop — the admin account has none, so this is refused.",
        expect: 401,
        safe: true,
      },
      {
        id: "guard-shop",
        method: "GET",
        path: "/api/shop",
        note: "Same guard for the shop record.",
        expect: 401,
        safe: true,
      },
      {
        id: "guard-products",
        method: "GET",
        path: "/api/products",
        note: "Same guard for catalog data.",
        expect: 401,
        safe: true,
      },
    ],
  },
];
