"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { BotMascot, EmptyInbox } from "@/components/brand";
import { useSession } from "@/components/session";
import { api, clockTime, timeAgo } from "@/lib/client";
import { toast } from "sonner";
import { ArrowLeft, Check, CheckCheck, Loader2, MessageCircle, MessageSquarePlus, Send, Sparkles, UserRound } from "lucide-react";
import { CHANNEL_LABEL } from "@/lib/channels";

function ChannelIcon({ channel, className = "" }: { channel: string; className?: string }) {
  if (channel === "telegram") return <Send className={`size-3 text-sky-600 ${className}`} aria-label="Telegram" />;
  if (channel === "test") return <Sparkles className={`size-3 text-muted-foreground ${className}`} aria-label="Test" />;
  return <MessageCircle className={`size-3 text-canopy ${className}`} aria-label="WhatsApp" />;
}

type Conv = {
  id: string;
  customerName: string;
  customerPhone: string;
  channel: string;
  status: string;
  handoffReason: string | null;
  unreadForOwner: number;
  lastMessageAt: string;
  lastMessage: { role: string; content: string } | null;
  orderCount: number;
};
type Msg = {
  id: string;
  role: "customer" | "agent" | "owner" | "system";
  content: string;
  meta: string | null;
  createdAt: string;
};

export function InboxView() {
  const { shop } = useSession();
  const [convs, setConvs] = useState<Conv[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "needs_owner" | "agent" | "owner">("all");
  const [channelFilter, setChannelFilter] = useState<"all" | "whatsapp" | "telegram">("all");
  const [testOpen, setTestOpen] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const res = await api.get<{ conversations: Conv[] }>("/api/conversations");
      setConvs(res.conversations.filter((c) => c.channel !== "test"));
      setOpenId((cur) => cur ?? res.conversations.find((c) => c.status === "needs_owner")?.id ?? res.conversations[0]?.id ?? null);
    } catch {
      setConvs([]);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadList();
    const t = setInterval(loadList, 5000);
    return () => clearInterval(t);
  }, [loadList]);

  const filtered = useMemo(
    () =>
      (convs ?? []).filter((c) => (filter === "all" ? true : c.status === filter)).filter((c) => (channelFilter === "all" ? true : c.channel === channelFilter)),
    [convs, filter, channelFilter]
  );

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-bold">Chats</h2>
          <p className="text-sm text-muted-foreground">WhatsApp & Telegram in one inbox — the agent replies automatically, jump in whenever a chat needs you.</p>
        </div>
        <SimulateButton onDone={() => { loadList(); setTestOpen(true); }} slug={shop?.slug ?? ""} />
      </div>

      <div className="grid overflow-hidden rounded-3xl border-2 bg-card shadow-lift lg:grid-cols-[340px_1fr]">
        {/* List */}
        <div className={`min-w-0 border-b lg:border-b-0 lg:border-r ${openId ? "hidden lg:block" : "block"}`}>
          <div className="flex gap-1.5 overflow-x-auto border-b p-3 no-scrollbar">
            {(["all", "whatsapp", "telegram"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setChannelFilter(f)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  channelFilter === f ? "bg-canopy text-canopy-foreground" : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {f === "all" ? "All channels" : CHANNEL_LABEL[f]}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5 overflow-x-auto p-3 no-scrollbar">
            {(["all", "needs_owner", "agent", "owner"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  filter === f ? "bg-canopy text-canopy-foreground" : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {f === "all" ? "All" : f === "needs_owner" ? "Needs you" : f === "agent" ? "Agent" : "Yours"}
              </button>
            ))}
          </div>
          <div className="thin-scroll max-h-[70vh] space-y-1 overflow-y-auto px-3 pb-3">
            {filtered.map((c) => (
              <ConvItem key={c.id} conv={c} active={c.id === openId} onClick={() => setOpenId(c.id)} />
            ))}
            {convs !== null && filtered.length === 0 && (
              <div className="py-10 text-center">
                <EmptyInbox className="mx-auto w-40" />
                <p className="mt-2 text-sm text-muted-foreground">Nothing here — quiet is fine too.</p>
              </div>
            )}
          </div>
        </div>

        {/* Chat panel */}
        <div className={`min-w-0 min-h-[70vh] ${openId ? "block" : "hidden lg:block"}`}>
          {openId ? (
            <ChatPanel key={openId} convId={openId} convs={convs} onChange={loadList} onBack={() => setOpenId(null)} />
          ) : (
            <div className="grid h-full place-items-center p-10 text-center">
              <div>
                <BotMascot size={120} mood="happy" className="mx-auto" />
                <p className="mt-3 text-sm text-muted-foreground">Pick a conversation, or simulate a customer to watch the agent work.</p>
              </div>
            </div>
          )}
        </div>
      </div>

      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Sparkles className="size-3.5 text-marigold-foreground" />
        {testOpen ? "New customer message processed — find it in the list." : "Tip: simulate a customer message to see the agent, hand-offs and take-over in action."}
      </p>
    </div>
  );
}

function SimulateButton({ slug, onDone }: { slug: string; onDone: () => void }) {
  const [name, setName] = useState("Jordan P.");
  const [text, setText] = useState("Hi! Do you have sourdough left today?");
  const [channel, setChannel] = useState<"whatsapp" | "telegram">("whatsapp");
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      if (channel === "telegram") {
        await api.post("/api/integrations", { action: "send_test_message", channel, text, });
      } else {
        await api.post("/api/public/simulate", {
          slug,
          name,
          text,
          from: `+1 555 ${Math.floor(1000 + Math.random() * 9000)}`,
        });
      }
      toast.success(`${CHANNEL_LABEL[channel]} message delivered`);
      onDone();
    } catch {
      toast.error("Could not simulate the message");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2 bg-card shadow-chunky">
          <MessageSquarePlus className="size-4" /> Simulate a customer
        </Button>
      </DialogTrigger>
      <DialogContent className="rounded-3xl">
        <DialogHeader>
          <DialogTitle className="font-heading">Pretend to be a customer</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Sends a message on the chosen channel through the real pipeline (webhook inbox → agent → reply) so you can watch it arrive in your inbox.
        </p>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {(["whatsapp", "telegram"] as const).map((c) => (
              <button
                key={c}
                onClick={() => setChannel(c)}
                className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-sm font-semibold transition-colors ${
                  channel === c ? "border-canopy bg-canopy/10 text-canopy" : "bg-card text-muted-foreground"
                }`}
              >
                {c === "whatsapp" ? <MessageCircle className="size-4" /> : <Send className="size-4" />}
                {CHANNEL_LABEL[c]}
              </button>
            ))}
          </div>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer name" aria-label="Customer name" disabled={channel === "telegram"} />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message" aria-label="Message" />
          <Button className="w-full bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={run} disabled={busy || !slug}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : "Send message"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ConvItem({ conv, active, onClick }: { conv: Conv; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors ${
        active ? "bg-accent shadow-chunky" : "hover:bg-muted"
      }`}
    >
      <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-secondary font-heading text-sm font-bold text-secondary-foreground">
        {conv.customerName.slice(0, 1)}
        {conv.unreadForOwner > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid size-4.5 min-w-4.5 place-items-center rounded-full bg-marigold px-1 text-[10px] font-bold text-marigold-foreground">
            {conv.unreadForOwner}
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <ChannelIcon channel={conv.channel} />
          <span className="truncate text-sm font-bold">{conv.customerName}</span>
          {conv.status === "needs_owner" && <span className="size-2 shrink-0 animate-pulse rounded-full bg-marigold" />}
        </span>
        <span className="block truncate text-xs text-muted-foreground">{conv.lastMessage?.content ?? ""}</span>
      </span>
      <span className="shrink-0 text-[11px] text-muted-foreground">{timeAgo(conv.lastMessageAt)}</span>
    </button>
  );
}

function ChatPanel({ convId, convs, onChange, onBack }: { convId: string; convs: Conv[] | null; onChange: () => void; onBack: () => void }) {
  const { shop } = useSession();
  const [conv, setConv] = useState<Conv | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [toggling, setToggling] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ conversation: Conv & { messages: Msg[] } }>(`/api/conversations/${convId}`);
      setConv(res.conversation);
      setMsgs(res.conversation.messages);
    } catch {
      /* ignore */
    }
  }, [convId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]);

  const metaOf = (m: Msg): Record<string, unknown> => {
    try {
      return m.meta ? JSON.parse(m.meta) : {};
    } catch {
      return {};
    }
  };

  async function setOwnerMode(action: "take_over" | "hand_back") {
    setToggling(true);
    try {
      await api.patch(`/api/conversations/${convId}`, { action });
      toast.success(action === "take_over" ? "You have the chat — the agent stepped back" : "Handed back to the agent");
      await load();
      onChange();
    } catch {
      toast.error("Could not switch mode");
    } finally {
      setToggling(false);
    }
  }

  async function send() {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    try {
      await api.post(`/api/conversations/${convId}/messages`, { text: body });
      setText("");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send");
    } finally {
      setSending(false);
    }
  }

  const status = conv?.status ?? "agent";

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center gap-3 border-b px-4 py-3">
        <Button
          variant="outline"
          size="icon"
          className="size-10 shrink-0 rounded-full bg-card shadow-chunky lg:hidden"
          onClick={onBack}
          aria-label="Back to conversation list"
        >
          <ArrowLeft className="size-4.5" />
        </Button>
        <span className="grid size-10 place-items-center rounded-full bg-secondary font-heading text-sm font-bold text-secondary-foreground">
          {conv?.customerName?.slice(0, 1) ?? "?"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate text-sm font-bold">
            <ChannelIcon channel={conv?.channel ?? "whatsapp"} />
            {conv?.customerName ?? "…"}
          </p>
          <p className="truncate text-xs text-muted-foreground">{conv?.customerPhone} · {CHANNEL_LABEL[conv?.channel ?? "whatsapp"]}</p>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
            {status === "owner" ? "You're replying" : status === "needs_owner" ? "Waiting for you" : "Agent on it"}
          </span>
          <Switch
            checked={status === "owner"}
            disabled={toggling}
            onCheckedChange={(v) => setOwnerMode(v ? "take_over" : "hand_back")}
            aria-label="Take over chat"
          />
        </div>
      </div>

      {/* Handoff banner */}
      {status === "needs_owner" && conv?.handoffReason && (
        <div className="flex items-start gap-2.5 border-b bg-marigold/15 px-4 py-2.5 text-xs text-marigold-foreground">
          <Sparkles className="mt-0.5 size-3.5 shrink-0" />
          <span><strong>Hand-off:</strong> {conv.handoffReason}</span>
        </div>
      )}

      {/* Messages */}
      <div className="thin-scroll flex-1 space-y-3 overflow-y-auto bg-background/60 p-4">
        {msgs.map((m) => {
          const meta = metaOf(m);
          if (m.role === "system") {
            return (
              <p key={m.id} className="mx-auto w-fit rounded-full bg-muted px-3.5 py-1 text-[11px] text-muted-foreground">
                {m.content}
              </p>
            );
          }
          const mine = m.role === "agent" || m.role === "owner";
          const delivery = String(meta.delivery ?? "");
          const trace = (meta.trace as { knowledge?: string[]; tools?: { name: string; args: Record<string, unknown>; result: string }[]; model?: string; rounds?: number; latencyMs?: number } | undefined) ?? undefined;
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className="max-w-[85%] space-y-1">
                <div
                  className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-chunky ${
                    m.role === "customer"
                      ? "rounded-bl-md border bg-card"
                      : m.role === "agent"
                        ? "rounded-br-md bg-canopy text-canopy-foreground"
                        : "rounded-br-md bg-secondary text-secondary-foreground"
                  }`}
                >
                  {mine && (
                    <p className="mb-0.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide opacity-70">
                      {m.role === "agent" ? "Agent" : "You"}
                    </p>
                  )}
                  <p className="whitespace-pre-wrap">{m.content}</p>
                </div>
                <div className={`flex items-center gap-1.5 px-1 text-[10px] text-muted-foreground ${mine ? "justify-end" : ""}`}>
                  <span>{clockTime(m.createdAt)}</span>
                  {mine && delivery && <DeliveryTicks state={delivery} />}
                  {m.role === "agent" && trace && <WhyBadge trace={trace} handoff={Boolean(meta.handoff)} />}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Composer */}
      <div className="border-t p-3">
        {status === "owner" ? (
          <div className="flex gap-2">
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), send())}
              placeholder="Reply as the owner…"
              aria-label="Reply as the owner"
            />
            <Button className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={send} disabled={sending || !text.trim()} aria-label="Send">
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            </Button>
          </div>
        ) : (
          <button
            onClick={() => setOwnerMode("take_over")}
            className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-3 text-sm font-semibold text-muted-foreground transition-colors hover:border-marigold hover:text-marigold-foreground"
          >
            <UserRound className="size-4" />
            {status === "needs_owner" ? "Take over — the customer is waiting for you" : "Take over to reply yourself"}
          </button>
        )}
        <p className="mt-2 text-center text-[10px] text-muted-foreground">
          {status === "owner"
            ? "Agent is silent while you're in the chat. Hand back when you're done."
            : "Agent replies automatically · " + (shop?.whatsappStatus === "connected" ? "WhatsApp connected (sandbox)" : "WhatsApp not connected")}
        </p>
      </div>
    </div>
  );
}

function DeliveryTicks({ state }: { state: string }) {
  if (state === "sent") return <Check className="size-3 opacity-60" aria-label="Sent" />;
  if (state === "delivered") return <CheckCheck className="size-3 opacity-60" aria-label="Delivered" />;
  if (state === "read") return <CheckCheck className="size-3 text-canopy" aria-label="Read" />;
  return null;
}

function WhyBadge({
  trace,
  handoff,
}: {
  trace: { knowledge?: string[]; tools?: { name: string; args: Record<string, unknown>; result: string }[]; model?: string; rounds?: number; latencyMs?: number };
  handoff: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen((o) => !o)}
        className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
      >
        {open ? "hide" : "why?"}
      </button>
      {open && (
        <div className="mt-1 w-full rounded-xl border bg-card p-3 text-left text-[11px] leading-relaxed shadow-chunky">
          <p className="font-bold">Why the agent said this</p>
          <p className="mt-1 text-muted-foreground">
            Read: {(trace.knowledge ?? []).join(", ") || "chat history only"} · {trace.model}
            {trace.rounds ? ` · ${trace.rounds} step${trace.rounds === 1 ? "" : "s"}` : ""}
            {trace.latencyMs ? ` · ${trace.latencyMs}ms` : ""}
          </p>
          {handoff && <p className="mt-1 font-semibold text-marigold-foreground">Handed off to the owner — agent stays silent until handed back.</p>}
          {(trace.tools ?? []).length > 0 && (
            <ul className="mt-1.5 space-y-1">
              {trace.tools!.map((t, i) => (
                <li key={i} className="rounded-lg bg-muted px-2 py-1">
                  <span className="font-mono font-bold">{t.name}</span>
                  <span className="text-muted-foreground"> → {t.result}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
