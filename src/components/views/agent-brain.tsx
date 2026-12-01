"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { BotMascot } from "@/components/brand";
import { api, ApiError } from "@/lib/client";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Bot, Loader2, Plus, RotateCcw, Save, Send, Sparkles, Trash2, Wrench } from "lucide-react";

type Profile = {
  enabled: boolean;
  tone: string;
  greeting: string;
  businessFacts: string;
  handoffRules: string;
  faq: string;
  engine?: string;
};

type TestMsg = {
  role: "customer" | "agent";
  content: string;
  trace?: { knowledge?: string[]; tools?: { name: string; result: string }[]; latencyMs?: number };
  handoff?: boolean;
};

const TONES = [
  { key: "warm", label: "Warm shopkeeper", hint: "friendly, light emojis" },
  { key: "playful", label: "Playful", hint: "fun, a little cheeky" },
  { key: "concise", label: "Concise", hint: "short, no emojis" },
  { key: "formal", label: "Formal", hint: "polite, professional" },
];

export function AgentBrainView() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [faq, setFaq] = useState<{ q: string; a: string }[]>([]);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get<{ profile: Profile }>("/api/agent-profile");
        setProfile(res.profile);
        setFaq(safeParse(res.profile.faq));
      } catch {
        toast.error("Could not load the agent profile");
      }
    })();
  }, []);

  function patch(p: Partial<Profile>) {
    setProfile((cur) => (cur ? { ...cur, ...p } : cur));
  }

  async function save() {
    if (!profile) return;
    setSaving(true);
    try {
      const res = await api.patch<{ profile: Profile }>("/api/agent-profile", { ...profile, faq, modelName: undefined });
      setProfile(res.profile);
      toast.success("Agent brain updated 🧠");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  if (!profile) {
    return (
      <div className="grid h-64 place-items-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl overflow-x-hidden">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BotMascot size={64} mood={profile.enabled ? "happy" : "sleepy"} />
          <div>
            <h2 className="font-heading text-2xl font-bold">Agent brain</h2>
            <p className="text-sm text-muted-foreground">What the agent knows, how it sounds, and when it calls for you.</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border-2 bg-card px-4 py-2.5 shadow-chunky">
          <span className="text-sm font-semibold">{profile.enabled ? "On duty" : "Paused"}</span>
          <Switch checked={profile.enabled} onCheckedChange={(v) => patch({ enabled: v })} aria-label="Enable agent" />
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        {/* Left: config */}
        <div className="min-w-0 space-y-6">
          {/* Tone */}
          <Card className="rounded-2xl border-2 shadow-chunky">
            <CardHeader className="pb-3">
              <CardTitle className="font-heading text-base">Voice & tone</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2.5 sm:grid-cols-2">
              {TONES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => patch({ tone: t.key })}
                  className={`rounded-2xl border-2 px-4 py-3 text-left transition-colors ${
                    profile.tone === t.key ? "border-canopy bg-canopy/10" : "bg-background hover:bg-muted"
                  }`}
                >
                  <p className="text-sm font-bold">{t.label}</p>
                  <p className="text-xs text-muted-foreground">{t.hint}</p>
                </button>
              ))}
            </CardContent>
          </Card>

          {/* Greeting + facts */}
          <Card className="rounded-2xl border-2 shadow-chunky">
            <CardHeader className="pb-3">
              <CardTitle className="font-heading text-base">Business knowledge</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="ab-greet">Greeting <span className="text-xs text-muted-foreground">(first message in a new chat)</span></Label>
                <Textarea id="ab-greet" rows={2} value={profile.greeting} onChange={(e) => patch({ greeting: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ab-facts">Facts the agent should know</Label>
                <Textarea
                  id="ab-facts"
                  rows={6}
                  value={profile.businessFacts}
                  onChange={(e) => patch({ businessFacts: e.target.value })}
                  placeholder={"Delivery is free within 3 km over $20.\nWe hold orders for 24h at the counter.\n…"}
                />
                <p className="text-xs text-muted-foreground">One fact per line. The agent quotes these instead of guessing.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ab-rules">Hand-off rules</Label>
                <Textarea id="ab-rules" rows={4} value={profile.handoffRules} onChange={(e) => patch({ handoffRules: e.target.value })} />
                <p className="text-xs text-muted-foreground">When any rule matches, the chat is flagged “Needs you” and the agent goes quiet.</p>
              </div>
            </CardContent>
          </Card>

          {/* FAQ */}
          <Card className="rounded-2xl border-2 shadow-chunky">
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="font-heading text-base">Quick FAQ</CardTitle>
              <Button variant="outline" size="sm" className="gap-1.5 bg-card" onClick={() => setFaq((f) => [...f, { q: "", a: "" }])}>
                <Plus className="size-3.5" /> Add
              </Button>
            </CardHeader>
            <CardContent className="relative space-y-3">
              {/* tap-anywhere-outside to close the expanded FAQ */}
              {openFaq !== null && (
                <div
                  className="fixed inset-0 z-20 cursor-default"
                  aria-hidden="true"
                  onClick={() => setOpenFaq(null)}
                  onMouseDown={() => setOpenFaq(null)}
                />
              )}
              {faq.map((f, i) =>
                openFaq === i ? (
                  <div key={i} className="relative z-30 space-y-2.5 rounded-2xl border-2 border-canopy/50 bg-background p-3.5 shadow-lift">
                    <div className="space-y-1">
                      <Label className="text-xs">Question</Label>
                      <Textarea
                        rows={2}
                        value={f.q}
                        onChange={(e) => setFaq((cur) => cur.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))}
                        placeholder="Do you deliver?"
                        autoFocus
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Answer</Label>
                      <Textarea
                        rows={4}
                        value={f.a}
                        onChange={(e) => setFaq((cur) => cur.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))}
                        placeholder="Yes — free within 3 km over $20."
                      />
                    </div>
                    <div className="flex items-center justify-between pt-0.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => {
                          setFaq((cur) => cur.filter((_, j) => j !== i));
                          setOpenFaq(null);
                        }}
                        aria-label={`Remove FAQ ${i + 1}`}
                      >
                        <Trash2 className="size-4" /> Remove
                      </Button>
                      <Button variant="outline" size="sm" className="bg-card" onClick={() => setOpenFaq(null)}>
                        Done
                      </Button>
                    </div>
                    <p className="text-[11px] text-muted-foreground">Tap anywhere outside to close.</p>
                  </div>
                ) : (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setOpenFaq(i)}
                    className="flex w-full items-start gap-2.5 rounded-2xl border bg-background p-3 text-left transition-colors hover:bg-muted"
                    aria-label={`Edit FAQ ${i + 1}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{f.q || "(untitled question)"}</span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">{f.a || "No answer yet"}</span>
                    </span>
                    <Trash2 className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                  </button>
                )
              )}
              {faq.length === 0 && <p className="text-sm text-muted-foreground">No FAQ yet — add the questions customers ask every day.</p>}
            </CardContent>
          </Card>

          <div className="flex items-center justify-between rounded-2xl border-2 bg-card px-5 py-4 shadow-chunky">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Sparkles className="size-3.5 text-marigold" /> Runs on the shop's AI agent — replies to customers automatically, around the clock.
            </p>
            <Button className="gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => setConfirmSave(true)} disabled={saving}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save brain
            </Button>
          </div>
          <ConfirmDialog
            open={confirmSave}
            onOpenChange={setConfirmSave}
            title="Save agent brain?"
            description="Your agent starts using this tone, knowledge, FAQ and hand-off rules for new customer replies right away."
            confirmLabel="Save brain"
            busy={saving}
            onConfirm={async () => {
              await save();
              setConfirmSave(false);
            }}
          />
        </div>

        {/* Right: test chat */}
        <TestChat enabled={profile.enabled} />
      </div>
    </div>
  );
}

function TestChat({ enabled }: { enabled: boolean }) {
  const [msgs, setMsgs] = useState<TestMsg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs]);

  async function send() {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setText("");
    setMsgs((m) => [...m, { role: "customer", content: body }]);
    try {
      const res = await api.post<{ reply: string; trace: TestMsg["trace"]; handoff: boolean }>("/api/agent/test-chat", { text: body });
      setMsgs((m) => [...m, { role: "agent", content: res.reply, trace: res.trace, handoff: res.handoff }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "agent", content: e instanceof ApiError ? e.message : "Something went wrong." }]);
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    try {
      await api.del("/api/agent/test-chat");
      setMsgs([]);
      toast.success("Test chat cleared");
    } catch {
      toast.error("Could not reset");
    }
  }

  return (
    <div className="min-w-0 xl:sticky xl:top-24 h-fit">
      <Card className="flex max-h-[calc(100vh-8rem)] flex-col overflow-hidden rounded-3xl border-2 shadow-lift">
        <CardHeader className="flex flex-row items-center justify-between border-b bg-secondary/50 py-3.5">
          <div className="flex items-center gap-2.5">
            <BotMascot size={40} mood="happy" />
            <div>
              <CardTitle className="font-heading text-sm">Test chat</CardTitle>
              <p className="text-[11px] text-muted-foreground">Only you see this — safe to play.</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="size-8" onClick={reset} aria-label="Reset test chat">
            <RotateCcw className="size-3.5" />
          </Button>
        </CardHeader>

        <div ref={scrollRef} className="thin-scroll flex-1 space-y-3 overflow-y-auto bg-background/60 p-4">
          {msgs.length === 0 && (
            <div className="py-8 text-center">
              <Sparkles className="mx-auto size-6 text-marigold-foreground" />
              <p className="mt-2 text-sm text-muted-foreground">Ask about a product, try to place an order, or demand a human.</p>
            </div>
          )}
          {msgs.map((m, i) =>
            m.role === "customer" ? (
              <div key={i} className="flex justify-start">
                <div className="max-w-[85%] rounded-2xl rounded-bl-md border bg-card px-4 py-2.5 text-sm break-words shadow-chunky">{m.content}</div>
              </div>
            ) : (
              <div key={i} className="flex justify-end">
                <div className="max-w-[85%] space-y-1">
                  <div className={`rounded-2xl rounded-br-md px-4 py-2.5 text-sm break-words shadow-chunky ${m.handoff ? "bg-marigold text-marigold-foreground" : "bg-canopy text-canopy-foreground"}`}>
                    {m.content}
                  </div>
                  {(m.trace?.tools?.length || m.trace?.knowledge?.length || m.handoff) && (
                    <div className="flex flex-wrap justify-end gap-1">
                      {m.handoff && <span className="rounded-full bg-marigold/20 px-2 py-0.5 text-[10px] font-bold text-marigold-foreground dark:text-marigold">hand-off</span>}
                      {(m.trace?.knowledge ?? []).map((k) => (
                        <span key={k} className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">📚 {k}</span>
                      ))}
                      {(m.trace?.tools ?? []).map((t, j) => (
                        <span key={j} className="inline-flex items-center gap-1 rounded-full bg-canopy/10 px-2 py-0.5 text-[10px] font-semibold text-canopy">
                          <Wrench className="size-2.5" /> {t.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          )}
          {busy && (
            <div className="flex justify-end">
              <div className="flex items-center gap-2 rounded-2xl rounded-br-md bg-canopy/70 px-4 py-2.5 text-sm text-canopy-foreground">
                <Bot className="size-3.5 animate-pulse" /> thinking…
              </div>
            </div>
          )}
        </div>

        <div className="border-t p-3">
          <div className="flex gap-2">
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), send())}
              placeholder={enabled ? "Talk to your agent…" : "Agent is paused"}
              disabled={!enabled}
              aria-label="Test chat message"
            />
            <Button className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={send} disabled={busy || !enabled} aria-label="Send test message">
              <Send className="size-4" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

function safeParse(raw: string) {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
