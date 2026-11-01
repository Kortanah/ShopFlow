"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useSession } from "@/components/session";
import { api, timeAgo } from "@/lib/client";
import { toast } from "sonner";
import { Copy, Loader2, MessageSquarePlus, Phone, PlugZap, RefreshCw, Send, Table2 } from "lucide-react";

function TelegramIcon({ className = "size-4" }: { className?: string }) {
  return <Send className={className} />;
}

type IntegrationData = {
  whatsapp: { status: string; number: string | null; webhookUrl: string; note: string };
  telegram: { status: string; botUsername: string | null; tokenSet: boolean; webhookUrl: string; note: string };
  sheets: { id: string; name: string; rows: number; status: string; note: string }[];
  recentEvents: { id: string; channel: string; providerMessageId: string; status: string; receivedAt: string }[];
  recentOutbound: { id: string; state: string; body: string; createdAt: string }[];
};

type SheetData = { id: string; name: string; columns: string[]; rows: string[][] };

export function IntegrationsView() {
  const { shop, refresh } = useSession();
  const [data, setData] = useState<IntegrationData | null>(null);
  const [sheets, setSheets] = useState<SheetData[]>([]);
  const [testing, setTesting] = useState(false);
  const [number, setNumber] = useState(shop?.whatsappNumber ?? "");
  const [tgUsername, setTgUsername] = useState(shop?.telegramBotUsername ?? "");
  const [tgToken, setTgToken] = useState("");

  async function load() {
    try {
      setData(await api.get<IntegrationData>("/api/integrations"));
      setSheets((await api.get<{ sheets: SheetData[] }>("/api/sheets")).sheets);
    } catch {
      toast.error("Could not load integrations");
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function sendTest(channel: "whatsapp" | "telegram") {
    setTesting(true);
    try {
      await api.post("/api/integrations", { action: "send_test_message", channel, text: "Hi! Is the sourdough still available?" });
      toast.success(`Test message processed on ${channel === "telegram" ? "Telegram" : "WhatsApp"} — check the inbox for the agent's reply`);
      await load();
    } catch {
      toast.error("Could not send the test message");
    } finally {
      setTesting(false);
    }
  }

  async function connect(action: "connect_whatsapp" | "disconnect_whatsapp") {
    try {
      await api.patch("/api/shop", { action, whatsappNumber: number });
      await refresh();
      await load();
      toast.success(action === "connect_whatsapp" ? "WhatsApp connected (sandbox)" : "WhatsApp disconnected");
    } catch {
      toast.error("Could not update the connection");
    }
  }

  async function connectTelegram(action: "connect_telegram" | "disconnect_telegram") {
    try {
      await api.patch("/api/shop", { action, botToken: tgToken, botUsername: tgUsername });
      await refresh();
      await load();
      setTgToken("");
      toast.success(action === "connect_telegram" ? "Telegram bot connected — customers can now reach the agent" : "Telegram disconnected");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update the connection");
    }
  }

  async function appendRow(sheetId: string, columns: string[]) {
    try {
      await api.post("/api/sheets", { sheetId, values: columns.map((c) => (c.toLowerCase().includes("sku") ? "MM-NEW-01" : c.toLowerCase().includes("product") ? "New item" : c.toLowerCase().includes("stock") ? "10" : "0.00")) });
      await load();
      toast.success("Row appended by the connector");
    } catch {
      toast.error("Could not append");
    }
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error(text);
    }
  }

  if (!data) {
    return <div className="grid h-64 place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  }

  const connected = data.whatsapp.status === "connected";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold">Integrations</h2>
        <p className="text-sm text-muted-foreground">Where your data comes from and where the agent can act.</p>
      </div>

      {/* WhatsApp */}
      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2.5 font-heading text-base">
              <span className="grid size-9 place-items-center rounded-xl bg-canopy text-canopy-foreground"><Phone className="size-4" /></span>
              WhatsApp Business
            </CardTitle>
            <Badge className={`rounded-full border-transparent px-3 py-1 ${connected ? "bg-canopy text-canopy-foreground" : "bg-marigold text-marigold-foreground"}`}>
              {connected ? "Connected (sandbox)" : "Not connected"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">{data.whatsapp.note}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Business number</label>
              <div className="flex gap-2">
                <Input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="+1 555 0142" />
                <Button variant="outline" className="bg-card" onClick={() => connect(connected ? "disconnect_whatsapp" : "connect_whatsapp")}>
                  {connected ? "Disconnect" : "Connect"}
                </Button>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Receiver webhook (signature-verified)</label>
              <div className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2.5">
                <span className="min-w-0 flex-1 truncate font-mono text-xs">{data.whatsapp.webhookUrl}</span>
                <Button variant="ghost" size="icon" className="size-7" onClick={() => copy(data.whatsapp.webhookUrl, "Webhook URL")} aria-label="Copy webhook URL">
                  <Copy className="size-3.5" />
                </Button>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button className="gap-2 shrink whitespace-normal bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => sendTest("whatsapp")} disabled={testing || !connected}>
              {testing ? <Loader2 className="size-4 animate-spin" /> : <MessageSquarePlus className="size-4" />}
              Run a test message through the pipeline
            </Button>
            <span className="text-xs text-muted-foreground">Webhook → durable inbox → agent → reply · idempotent & retriable</span>
          </div>

          {/* Recent events */}
          <div className="rounded-2xl border bg-background p-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold"><RefreshCw className="size-3" /> Durable webhook inbox (last 8)</p>
            <div className="thin-scroll max-h-40 space-y-1 overflow-y-auto">
              {data.recentEvents.map((e) => (
                <div key={e.id} className="flex items-center gap-2 rounded-lg bg-card px-3 py-1.5 text-[11px]">
                  <Badge variant="outline" className={`rounded-full px-2 py-0 text-[10px] ${e.status === "processed" ? "text-canopy" : e.status === "failed" ? "text-destructive" : ""}`}>{e.status}</Badge>
                  <Badge variant="outline" className="rounded-full px-2 py-0 text-[10px] capitalize">{e.channel}</Badge>
                  <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground">{e.providerMessageId}</span>
                  <span className="text-muted-foreground">{timeAgo(e.receivedAt)}</span>
                </div>
              ))}
              {data.recentEvents.length === 0 && <p className="py-3 text-center text-xs text-muted-foreground">No webhook events yet — send a test message.</p>}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Telegram */}
      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2.5 font-heading text-base">
              <span className="grid size-9 place-items-center rounded-xl bg-sky-500/15 text-sky-600"><TelegramIcon /></span>
              Telegram bot
            </CardTitle>
            <Badge className={`rounded-full border-transparent px-3 py-1 ${data.telegram.status === "connected" ? "bg-canopy text-canopy-foreground" : "bg-marigold text-marigold-foreground"}`}>
              {data.telegram.status === "connected" ? "Connected" : "Not connected"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">{data.telegram.note}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Bot username (from @BotFather)</label>
              <Input value={tgUsername} onChange={(e) => setTgUsername(e.target.value)} placeholder="MarigoldHelpBot" disabled={data.telegram.status === "connected"} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Bot token {data.telegram.tokenSet ? "(saved — paste to replace)" : ""}</label>
              <Input value={tgToken} onChange={(e) => setTgToken(e.target.value)} placeholder="123456789:AAHx…" type="password" autoComplete="off" />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Receiver webhook (secret-token verified)</label>
              <div className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2.5">
                <span className="min-w-0 flex-1 truncate font-mono text-xs">{data.telegram.webhookUrl}</span>
                <Button variant="ghost" size="icon" className="size-7" onClick={() => copy(data.telegram.webhookUrl, "Telegram webhook URL")} aria-label="Copy Telegram webhook URL">
                  <Copy className="size-3.5" />
                </Button>
              </div>
            </div>
            <div className="flex items-end gap-2">
              {data.telegram.status === "connected" ? (
                <Button variant="outline" className="bg-card" onClick={() => connectTelegram("disconnect_telegram")}>Disconnect</Button>
              ) : (
                <Button className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => connectTelegram("connect_telegram")}>Connect bot</Button>
              )}
              <Button variant="outline" className="bg-card" onClick={() => sendTest("telegram")} disabled={testing}>
                <Send className="size-3.5" /> Test Telegram
              </Button>
            </div>
          </div>
          <p className="rounded-xl bg-secondary px-4 py-3 text-xs leading-relaxed text-secondary-foreground">
            Setup: message <strong>@BotFather → /newbot</strong> → paste the username + token here. Once this app is on a public
            domain, register the webhook with <strong>/setwebhook</strong> (BotFather asks for the URL and a secret — copy it from
            the shop's record or rotate by reconnecting). Until then the sandbox simulator runs the same pipeline.
          </p>
        </CardContent>
      </Card>

      {/* Google Sheets */}
      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2.5 font-heading text-base">
              <span className="grid size-9 place-items-center rounded-xl bg-secondary text-secondary-foreground"><Table2 className="size-4" /></span>
              Google Sheets
            </CardTitle>
            <Badge className="rounded-full border-transparent bg-canopy px-3 py-1 text-canopy-foreground">Connected (sandbox)</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            The connector runs server-side only: flow nodes read live rows into the agent's context and append rows when tools fire. In production this is the Google Sheets API via the same interface.
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            {sheets.map((s) => (
              <div key={s.id} className="overflow-hidden rounded-2xl border">
                <div className="flex items-center justify-between border-b bg-muted px-3 py-2">
                  <p className="text-xs font-bold">{s.name}</p>
                  <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-[11px]" onClick={() => appendRow(s.id, s.columns)}>
                    <PlugZap className="size-3" /> Append row
                  </Button>
                </div>
                <div className="thin-scroll overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead>
                      <tr className="border-b bg-background">
                        {s.columns.map((c) => (
                          <th key={c} className="px-3 py-1.5 font-bold">{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {s.rows.slice(0, 5).map((r, i) => (
                        <tr key={i} className="border-b last:border-0">
                          {r.map((cell, j) => (
                            <td key={j} className="whitespace-nowrap px-3 py-1.5 text-muted-foreground">{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="px-3 py-1.5 text-[10px] text-muted-foreground">{s.rows.length} rows total</p>
              </div>
            ))}
            {sheets.length === 0 && <p className="text-sm text-muted-foreground">No sheets connected yet.</p>}
          </div>
        </CardContent>
      </Card>

      {/* Outbound log */}
      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2.5 font-heading text-base">
            <span className="grid size-9 place-items-center rounded-xl bg-marigold/20 text-marigold-foreground"><Send className="size-4" /></span>
            Outbound delivery log
          </CardTitle>
        </CardHeader>
        <CardContent className="thin-scroll max-h-56 space-y-1 overflow-y-auto">
          {data.recentOutbound.map((o) => (
            <div key={o.id} className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2 text-xs">
              <Badge variant="outline" className={`rounded-full px-2 py-0 text-[10px] ${o.state === "read" ? "text-canopy" : ""}`}>{o.state}</Badge>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{o.body}</span>
              <span className="shrink-0 text-muted-foreground">{timeAgo(o.createdAt)}</span>
            </div>
          ))}
          {data.recentOutbound.length === 0 && <p className="py-3 text-center text-xs text-muted-foreground">No outbound messages yet.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
