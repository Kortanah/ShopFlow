#!/usr/bin/env python3
"""Batch 8 part 3: AiTab unified provider path (no built-in branch, fetch-models inline
with the model input) + payouts/events/trash filters + agent-brain copy."""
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
    print(f"ok  {path}: {old.strip().splitlines()[0][:60]!r}")

P = "src/components/views/admin.tsx"

# ── AiTab state init ──
rep(P, '''function AiTab({ ai, onSaved }: { ai: AdminAiConfig; onSaved: () => void }) {
  const [provider, setProvider] = useState(ai.provider || "built-in");
  const [wire, setWire] = useState<string>(ai.wire ?? "openai");
  const [baseUrl, setBaseUrl] = useState(ai.baseUrl);
  const [model, setModel] = useState(ai.model);
  const [apiKey, setApiKey] = useState("");
  const [models, setModels] = useState<string[]>(ai.allowedModels);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);''',
'''function AiTab({ ai, onSaved }: { ai: AdminAiConfig; onSaved: () => void }) {
  const initialProvider = AI_PRESETS.some((p) => p.id === ai.provider) ? ai.provider : "zai";
  const [provider, setProvider] = useState(initialProvider);
  const [wire, setWire] = useState<string>(ai.wire ?? "openai");
  const [baseUrl, setBaseUrl] = useState(ai.baseUrl || (AI_PRESETS.find((p) => p.id === initialProvider)?.baseUrl ?? ""));
  const [model, setModel] = useState(ai.model);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);''')

rep(P, '''  const preset = AI_PRESETS.find((p) => p.id === provider) ?? AI_PRESETS[0];
  const isBuiltIn = provider === "built-in";''',
'''  const preset = AI_PRESETS.find((p) => p.id === provider) ?? AI_PRESETS[0];''')

# ── save / test payloads (single provider shape) ──
rep(P, '''      await api.put("/api/admin/settings", {
        ai: isBuiltIn
          ? { provider, model, allowedModels: models }
          : { provider, wire, baseUrl, model, apiKey: apiKey || undefined },
      });''',
'''      await api.put("/api/admin/settings", {
        ai: { provider, wire, baseUrl, model, apiKey: apiKey || undefined },
      });''')

rep(P, '''        isBuiltIn ? { provider: "built-in", model } : { provider, wire, baseUrl, model, apiKey: apiKey || undefined }''',
'''        { provider, wire, baseUrl, model, apiKey: apiKey || undefined }''')

# ── drop addCustom ──
rep(P, '''  function addCustom() {
    const m = custom.trim();
    if (!m || models.includes(m)) return;
    setModels((ms) => [...ms, m]);
    setCustom("");
  }

  return (''',
'''  return (''')

# ── provider picker hint now always shown ──
rep(P, '''        {!isBuiltIn && <p className="text-xs text-muted-foreground">API key: {preset.keyHint}</p>}''',
'''        <p className="text-xs text-muted-foreground">API key: {preset.keyHint}</p>''')

# ── excise the built-in JSX branch, replace with unified fields ──
s = open(P).read()
start = s.index("      {isBuiltIn ? (")
end_marker = '\n      )}\n\n      <div className="flex flex-wrap gap-2">'
end = s.index(end_marker, start)
new_block = '''      <div className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Wire format (how messages are sent)</p>
        <div className="flex flex-wrap gap-2">
          {(["openai", "anthropic", "gemini"] as const).map((w) => (
            <button
              key={w}
              onClick={() => setWire(w)}
              className={`rounded-full border px-3.5 py-1.5 font-mono text-xs transition-colors ${
                w === wire ? "border-canopy bg-canopy text-canopy-foreground" : "bg-background hover:bg-muted"
              }`}
            >
              {w === "openai" ? "OpenAI-compatible" : w === "anthropic" ? "Anthropic (Claude)" : "Google Gemini"}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {wire === "openai" && "POST {base}/chat/completions — works for Z.ai, OpenAI, DeepSeek, Groq, OpenRouter, Ollama, vLLM, LM Studio…"}
          {wire === "anthropic" && "POST {base}/v1/messages — Claude and Claude-compatible gateways."}
          {wire === "gemini" && "POST {base}/models/{model}:generateContent — Google Gemini API."}
        </p>
      </div>

      <div className="space-y-3.5">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold">Base URL *</label>
          <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.openai.com/v1 or http://localhost:11434/v1" className="font-mono text-xs" />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold">Model name *</label>
          <div className="flex gap-2">
            <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder="gpt-4o-mini / llama3.2 / glm-4.6" className="min-w-0 flex-1 font-mono text-xs" />
            <Button type="button" variant="outline" className="shrink-0 gap-1.5 bg-card" onClick={fetchModels} disabled={fetching || (!baseUrl.trim() && !preset.baseUrl)}>
              {fetching ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
              Fetch available models
            </Button>
          </div>
          {(fetched ?? preset.models).length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {(fetched ?? preset.models).map((m) => (
                <button key={m} onClick={() => setModel(m)} className={`rounded-full border px-2.5 py-1 font-mono text-[11px] ${m === model ? "border-canopy bg-canopy/10 text-canopy" : "bg-background hover:bg-muted"}`}>
                  {m}
                </button>
              ))}
            </div>
          )}
          <p className="text-[11px] text-muted-foreground">
            {fetched
              ? `Live list from ${preset.label} — ${fetched.length} models. Or type any other id your server exposes.`
              : "Type the model id, or fetch the live list — uses the key you just typed, or the one already stored."}
          </p>
          {fetchMsg && (
            <p role="status" className={`rounded-xl border px-3 py-2 text-xs font-medium ${fetchMsg.ok ? "border-canopy/30 bg-canopy/10 text-canopy" : "border-destructive/30 bg-destructive/10 text-destructive"}`}>
              {fetchMsg.text}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold">API key {preset.keyOptional ? "(optional)" : "*"}</label>
          <Input
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            type="password"
            autoComplete="off"
            placeholder={ai.apiKeySet ? `Stored ${ai.apiKeyMask ?? "••••"} — paste a new key to replace` : "Paste the provider's API key"}
          />
          <p className="text-[11px] text-muted-foreground">Stored encrypted in the vault — never shown again, never sent to the browser.</p>
        </div>
      </div>'''
s = s[:start] + new_block + s[end + 1:]
open(P, "w").write(s)
print("ok  AiTab JSX branch replaced")

rep(P, '''        <Button className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => setConfirmSave(true)} disabled={busy || (!isBuiltIn && (!baseUrl.trim() || !model.trim())) || (isBuiltIn && models.length === 0)}>''',
'''        <Button className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => setConfirmSave(true)} disabled={busy || !baseUrl.trim() || !model.trim()}>''')

# ── MODEL_PRESETS const no longer used ──
rep(P, 'const MODEL_PRESETS = ["glm-4.6", "glm-4.5", "glm-4.5-air", "glm-4.5-flash", "glm-4-32b-0414-128k"];\n', '')

# ── PayoutsTab filter ──
rep(P, '''function PayoutsTab() {
  const [data, setData] = useState<PayoutsData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);''',
'''function PayoutsTab() {
  const [data, setData] = useState<PayoutsData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");''')

rep(P, '''  const pending = data.withdrawals.filter((w) => w.status === "pending");
  const processed = data.withdrawals.filter((w) => w.status !== "pending");''',
'''  const pending = data.withdrawals.filter((w) => w.status === "pending");
  const processed = data.withdrawals.filter((w) => w.status !== "pending");
  const f = q.trim().toLowerCase();
  const balanceRows = data.shops.filter((s) => (s.salesGross > 0 || s.pending > 0 || s.usePlatformPayments) && (!f || [s.name, s.usePlatformPayments ? "platform payments" : "own paystack"].join(" ").toLowerCase().includes(f)));''')

rep(P, '''      {/* Per-shop balances */}
      <div className="overflow-x-auto rounded-3xl border-2 bg-card shadow-chunky">''',
'''      {/* Per-shop balances */}
      <div className="flex flex-wrap items-center gap-2">
        <TableFilter value={q} onChange={setQ} placeholder="Filter by shop or payment mode…" label="Filter shop balances" />
      </div>
      <div className="overflow-x-auto rounded-3xl border-2 bg-card shadow-chunky">''')

rep(P, '''            {data.shops.filter((s) => s.salesGross > 0 || s.pending > 0 || s.usePlatformPayments).map((s) => (''',
'''            {balanceRows.map((s) => (''')

# ── EventsTab filters ──
rep(P, '''    outbound: { id: string; provider: string; state: string; body: string; createdAt: string; shop: { name: string; slug: string } | null }[];
  } | null>(null);''',
'''    outbound: { id: string; provider: string; state: string; body: string; createdAt: string; shop: { name: string; slug: string } | null }[];
  } | null>(null);
  const [qW, setQW] = useState("");
  const [qO, setQO] = useState("");''')

rep(P, '''  return (
    <div className="grid gap-4 lg:grid-cols-2">''',
'''  const fW = qW.trim().toLowerCase();
  const fO = qO.trim().toLowerCase();
  const webhookRows = (data?.events ?? []).filter((e) => !fW || [e.status, e.channel, e.shop?.name ?? "", e.providerMessageId, e.error ?? ""].join(" ").toLowerCase().includes(fW));
  const outboundRows = (data?.outbound ?? []).filter((o) => !fO || [o.state, o.provider, o.shop?.name ?? "", o.body].join(" ").toLowerCase().includes(fO));

  return (
    <div className="grid gap-4 lg:grid-cols-2">''')

rep(P, '''        <p className="mb-3 font-heading font-bold">Webhook events (all channels)</p>''',
'''        <p className="mb-3 font-heading font-bold">Webhook events (all channels)</p>
        <div className="mb-3">
          <TableFilter value={qW} onChange={setQW} placeholder="Filter by shop, channel or status…" label="Filter webhook events" />
        </div>''')

rep(P, '''          {(data?.events ?? []).map((e) => (''',
'''          {webhookRows.map((e) => (''')

rep(P, '''          {data !== null && data.events.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No webhook events yet.</p>}''',
'''          {data !== null && webhookRows.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{fW ? "Nothing matches the filter." : "No webhook events yet."}</p>}''')

rep(P, '''        <p className="mb-3 font-heading font-bold">Outbound deliveries</p>''',
'''        <p className="mb-3 font-heading font-bold">Outbound deliveries</p>
        <div className="mb-3">
          <TableFilter value={qO} onChange={setQO} placeholder="Filter by shop, provider or text…" label="Filter outbound deliveries" />
        </div>''')

rep(P, '''          {(data?.outbound ?? []).map((o) => (''',
'''          {outboundRows.map((o) => (''')

rep(P, '''          {data !== null && data.outbound.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No outbound messages yet.</p>}''',
'''          {data !== null && outboundRows.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{fO ? "Nothing matches the filter." : "No outbound messages yet."}</p>}''')

# ── TrashTab filter ──
rep(P, '''  const [groups, setGroups] = useState<TrashGroup[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);''',
'''  const [groups, setGroups] = useState<TrashGroup[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");''')

rep(P, '''  if (groups === null) return <div className="grid h-64 place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  return (''',
'''  if (groups === null) return <div className="grid h-64 place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  const f = q.trim().toLowerCase();
  const visibleGroups = f ? groups.map((g) => ({ ...g, rows: g.rows.filter((r) => [r.label, r.detail ?? ""].join(" ").toLowerCase().includes(f)) })).filter((g) => g.rows.length > 0) : groups;

  return (''')

rep(P, '''          Restore puts it back into the app; purge removes it permanently.
        </p>
      </div>''',
'''          Restore puts it back into the app; purge removes it permanently.
        </p>
        <div className="mt-3">
          <TableFilter value={q} onChange={setQ} placeholder="Filter the trash…" label="Filter trash" />
        </div>
      </div>''')

rep(P, '''      {groups.map((g) => (''',
'''      {visibleGroups.map((g) => (''')

rep(P, '''      {groups.length === 0 && (
        <div className="rounded-3xl border-2 border-dashed py-12 text-center">
          <CheckCircle2 className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">The trash is empty.</p>
        </div>
      )}''',
'''      {groups.length === 0 && (
        <div className="rounded-3xl border-2 border-dashed py-12 text-center">
          <CheckCircle2 className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">The trash is empty.</p>
        </div>
      )}

      {groups.length > 0 && visibleGroups.length === 0 && (
        <div className="rounded-3xl border-2 border-dashed py-12 text-center">
          <p className="text-sm text-muted-foreground">Nothing matches the filter.</p>
        </div>
      )}''')

# ── agent-brain copy: the dedicated runtime no longer exists ──
rep("src/components/views/agent-brain.tsx",
    "Runs on our built-in AI agent — no setup, no keys, always on.",
    "Runs on the shop's AI agent — replies to customers automatically, around the clock.")

if FAILS:
    print("\nFAILED anchors:")
    for x in FAILS:
        print(" -", x)
    sys.exit(1)
print("part 3 done")
