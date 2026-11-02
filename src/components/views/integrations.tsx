"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSession } from "@/components/session";
import { api, ApiError, timeAgo } from "@/lib/client";
import { toast } from "sonner";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  MessageSquarePlus,
  Phone,
  PlugZap,
  RefreshCw,
  Send,
  ShieldCheck,
  Table2,
} from "lucide-react";

type IntegrationData = {
  whatsapp: {
    status: string;
    number: string | null;
    enabled: boolean;
    real: boolean;
    webhookUrl: string;
    webhookReady: boolean;
    verifyToken: string;
    note: string;
  };
  telegram: {
    status: string;
    botUsername: string | null;
    tokenSet: boolean;
    enabled: boolean;
    webhookUrl: string;
    webhookReady: boolean;
    note: string;
  };
  sheets: { id: string; name: string; rows: number; status: string; note: string }[];
  recentEvents: { id: string; channel: string; providerMessageId: string; status: string; receivedAt: string }[];
  recentOutbound: { id: string; state: string; body: string; createdAt: string }[];
};

type SheetData = { id: string; name: string; columns: string[]; rows: string[][] };

function TelegramIcon({ className = "size-4" }: { className?: string }) {
  return <Send className={className} />;
}

function FacebookIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.9h2.54V9.85c0-2.52 1.5-3.9 3.77-3.9 1.1 0 2.24.19 2.24.19v2.47h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.9h-2.33V22c4.78-.76 8.44-4.92 8.44-9.94Z" />
    </svg>
  );
}

function ErrorNote({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-[13px] font-medium leading-relaxed text-destructive">
      {message}
    </p>
  );
}

/** Switch + hint that controls whether a channel's button appears on the public mini shop. */
function ChannelVisibility({
  channel,
  enabled,
  connected,
  onToggle,
}: {
  channel: "whatsapp" | "telegram";
  enabled: boolean;
  connected: boolean;
  onToggle: (v: boolean) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-background px-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-bold">Show on my mini shop</p>
        <p className="text-xs text-muted-foreground">
          {enabled ? "Customers see the button and can reach you here." : connected ? "Hidden — customers won't see this button." : "Connect first, then show it."}
        </p>
      </div>
      <Switch checked={enabled} onCheckedChange={onToggle} aria-label={`Show ${channel} on mini shop`} />
    </div>
  );
}

/** Guided, step-by-step connection for the real Meta WhatsApp Cloud API. */
function WhatsAppWizard({
  open,
  onOpenChange,
  onConnected,
  webhookUrl,
  verifyToken,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onConnected: () => Promise<void>;
  webhookUrl: string;
  verifyToken: string;
}) {
  const [step, setStep] = useState<"intro" | "credentials" | "webhook">("intro");
  const [accessToken, setAccessToken] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function verify() {
    setError("");
    if (!accessToken.trim()) return setError("Paste your WhatsApp access token first — see step 2 of the checklist.");
    if (!phoneNumberId.trim()) return setError("Enter the Phone Number ID — the numeric ID under WhatsApp → API Setup in your Meta app.");
    setBusy(true);
    try {
      await api.patch("/api/shop", {
        action: "connect_whatsapp_real",
        accessToken: accessToken.trim(),
        phoneNumberId: phoneNumberId.trim(),
        wabaId: wabaId.trim() || undefined,
        appSecret: appSecret.trim() || undefined,
      });
      await onConnected();
      setStep("webhook");
      toast.success("WhatsApp connected — Meta verified your credentials");
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "Could not verify with Meta — check the credentials and try again.";
      setError(msg);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setStep("intro");
    setError("");
    setAccessToken("");
    setPhoneNumberId("");
    setWabaId("");
    setAppSecret("");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) reset();
      }}
    >
      <DialogContent className="max-h-[88vh] overflow-y-auto rounded-3xl p-6 sm:max-w-lg">
        {step === "intro" && (
          <div>
            <DialogHeader className="text-left">
              <DialogTitle className="font-heading">Connect WhatsApp for real</DialogTitle>
              <DialogDescription className="text-sm leading-relaxed">
                This uses the official <strong>Meta WhatsApp Cloud API</strong> — real customers message your real number, your agent
                replies in place. Have these ready:
              </DialogDescription>
            </DialogHeader>
            <ol className="mt-4 space-y-2.5 text-sm">
              {[
                "A Meta Business account with a WhatsApp-enabled app (developers.facebook.com → Create app → Business → add the WhatsApp product).",
                "A WhatsApp business phone number added in the app (API Setup page).",
                "The Phone Number ID from WhatsApp → API Setup.",
                "A permanent access token: Meta Business Settings → Users → System users → generate token with whatsapp_business_messaging permission.",
              ].map((t, i) => (
                <li key={i} className="flex gap-2.5 rounded-2xl border bg-background p-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-canopy text-xs font-bold text-canopy-foreground">{i + 1}</span>
                  <span className="leading-relaxed text-muted-foreground">{t}</span>
                </li>
              ))}
            </ol>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button className="flex-1 gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => setStep("credentials")}>
                <ShieldCheck className="size-4" /> I have everything — start
              </Button>
              <Button variant="outline" className="gap-2 bg-card" onClick={() => window.open("https://developers.facebook.com/", "_blank", "noopener")}>
                <ExternalLink className="size-4" /> Meta dashboard
              </Button>
            </div>
          </div>
        )}

        {step === "credentials" && (
          <div>
            <DialogHeader className="text-left">
              <DialogTitle className="font-heading">Your Cloud API credentials</DialogTitle>
              <DialogDescription className="text-sm leading-relaxed">
                ShopFlow verifies them with Meta in real time before saving. Tokens are stored server-side and never shown again.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 space-y-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Access token *</label>
                <Input value={accessToken} onChange={(e) => setAccessToken(e.target.value)} type="password" autoComplete="off" placeholder="EAAG…" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Phone number ID *</label>
                <Input value={phoneNumberId} onChange={(e) => setPhoneNumberId(e.target.value)} inputMode="numeric" placeholder="123456789012345" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">WhatsApp Business account ID</label>
                  <Input value={wabaId} onChange={(e) => setWabaId(e.target.value)} inputMode="numeric" placeholder="optional" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">App secret</label>
                  <Input value={appSecret} onChange={(e) => setAppSecret(e.target.value)} type="password" autoComplete="off" placeholder="optional — webhook security" />
                </div>
              </div>
              {error && <ErrorNote message={error} />}
              <div className="flex gap-2">
                <Button variant="outline" className="bg-card" onClick={() => setStep("intro")}>
                  Back
                </Button>
                <Button className="flex-1 gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={verify} disabled={busy}>
                  {busy ? (
                    <>
                      <Loader2 className="size-4 animate-spin" /> Verifying with Meta…
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="size-4" /> Verify & connect
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        )}

        {step === "webhook" && (
          <div>
            <DialogHeader className="text-left">
              <DialogTitle className="flex items-center gap-2 font-heading">
                <CheckCircle2 className="size-5 text-canopy" /> Connected — one last step
              </DialogTitle>
              <DialogDescription className="text-sm leading-relaxed">
                To receive customer messages, add this webhook in your Meta app → WhatsApp → Configuration, then subscribe to the
                <strong> messages</strong> field.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 space-y-2.5">
              {[
                { label: "Callback URL", value: webhookUrl },
                { label: "Verify token", value: verifyToken },
              ].map((row) => (
                <div key={row.label} className="space-y-1">
                  <p className="text-xs font-semibold">{row.label}</p>
                  <div className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2.5">
                    <span className="min-w-0 flex-1 truncate font-mono text-xs">{row.value}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      aria-label={`Copy ${row.label}`}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(row.value);
                          toast.success(`${row.label} copied`);
                        } catch {
                          toast.error(row.value);
                        }
                      }}
                    >
                      <Copy className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
              <p className="rounded-xl bg-secondary px-4 py-3 text-xs leading-relaxed text-secondary-foreground">
                Tip: the webhook starts receiving events as soon as Meta's check passes (ShopFlow answers the handshake automatically).
                Customers who message you first can be replied to freely for 24 hours — first contact needs an approved template.
              </p>
              <Button className="w-full bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function IntegrationsView() {
  const { shop, refresh } = useSession();
  const [data, setData] = useState<IntegrationData | null>(null);
  const [sheets, setSheets] = useState<SheetData[]>([]);
  const [testing, setTesting] = useState(false);
  const [tgToken, setTgToken] = useState("");
  const [tgBusy, setTgBusy] = useState(false);
  const [tgError, setTgError] = useState("");
  const [waError, setWaError] = useState("");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [fbReady, setFbReady] = useState(false);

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
    // Is the platform's Meta app configured? Then owners get the official dialog.
    api
      .get<{ available: boolean }>("/api/integrations/whatsapp/oauth/status")
      .then((s) => setFbReady(Boolean(s.available)))
      .catch(() => setFbReady(false));
  }, []);

  // Result of the Embedded Signup popup (posted by the OAuth callback bridge page).
  useEffect(() => {
    function onMsg(e: MessageEvent) {
      if (e.origin !== window.location.origin) return;
      const d = e.data as { type?: string; ok?: boolean; message?: string } | null;
      if (!d || d.type !== "sf-wa-oauth") return;
      if (d.ok) {
        toast.success("WhatsApp connected with Facebook 🎉");
        setWaError("");
        setWizardOpen(false);
        void load();
        void refresh();
      } else {
        setWaError(d.message || "Facebook couldn't finish the connection — try again or use the guided setup below.");
      }
    }
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  function connectWithFacebook() {
    const w = 560;
    const h = 740;
    const left = Math.max(0, Math.round((window.screen.width - w) / 2));
    const top = Math.max(0, Math.round((window.screen.height - h) / 2));
    window.open("/api/integrations/whatsapp/oauth/start", "sf-wa-oauth", `popup=yes,width=${w},height=${h},left=${left},top=${top}`);
  }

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

  async function toggleChannel(channel: "whatsapp" | "telegram", enabled: boolean) {
    setWaError("");
    setTgError("");
    try {
      await api.patch("/api/shop", { action: "toggle_channel", channel, enabled });
      await refresh();
      await load();
      toast.success(
        enabled
          ? `${channel === "telegram" ? "Telegram" : "WhatsApp"} button is back on your mini shop`
          : `${channel === "telegram" ? "Telegram" : "WhatsApp"} button hidden from your mini shop`
      );
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "Could not update the channel";
      if (channel === "whatsapp") setWaError(msg);
      else setTgError(msg);
      toast.error(msg);
      await load();
    }
  }

  async function connectTelegram() {
    setTgError("");
    setTgBusy(true);
    try {
      const res = await api.patch<{ telegram?: { botName?: string; botUsername?: string; webhookSet?: boolean; webhookNote?: string } }>("/api/shop", {
        action: "connect_telegram",
        botToken: tgToken,
      });
      setTgToken("");
      await refresh();
      await load();
      const t = res?.telegram;
      toast.success(t?.botUsername ? `Bot @${t.botUsername} verified — your Telegram agent is live` : "Telegram bot connected");
      if (t?.webhookNote) (t.webhookSet ? toast.success : toast)(t.webhookNote);
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "Could not connect the bot — check the token and try again";
      setTgError(msg);
      toast.error(msg);
    } finally {
      setTgBusy(false);
    }
  }

  async function disconnect(action: "disconnect_whatsapp" | "disconnect_telegram") {
    try {
      await api.patch("/api/shop", { action });
      await refresh();
      await load();
      toast.success(action === "disconnect_whatsapp" ? "WhatsApp disconnected" : "Telegram disconnected");
    } catch {
      toast.error("Could not update the connection");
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

  const waConnected = data.whatsapp.status === "connected";
  const tgConnected = data.telegram.status === "connected";
  const bothHidden = !data.whatsapp.enabled && !data.telegram.enabled;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold">Integrations</h2>
        <p className="text-sm text-muted-foreground">Where your data comes from and where the agent can act.</p>
      </div>

      {bothHidden && (
        <p className="rounded-2xl border border-marigold/40 bg-marigold/15 px-4 py-3 text-sm font-medium text-marigold-foreground">
          Both chat buttons are currently hidden — customers can still browse your mini shop, but they can't reach your agent in chat. Flip at least one switch below.
        </p>
      )}

      {/* WhatsApp */}
      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2.5 font-heading text-base">
              <span className="grid size-9 place-items-center rounded-xl bg-canopy text-canopy-foreground"><Phone className="size-4" /></span>
              WhatsApp Business
            </CardTitle>
            <Badge className={`rounded-full border-transparent px-3 py-1 ${waConnected ? (data.whatsapp.real ? "bg-canopy text-canopy-foreground" : "bg-secondary text-secondary-foreground") : "bg-marigold text-marigold-foreground"}`}>
              {waConnected ? (data.whatsapp.real ? "Connected · Meta Cloud API" : "Connected (sandbox)") : "Not connected"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">{data.whatsapp.note}</p>

          {waConnected && (
            <ChannelVisibility
              channel="whatsapp"
              enabled={data.whatsapp.enabled}
              connected={waConnected}
              onToggle={(v) => toggleChannel("whatsapp", v)}
            />
          )}
          {waError && <ErrorNote message={waError} />}

          {waConnected ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" className="bg-card" onClick={() => disconnect("disconnect_whatsapp")}>
                Disconnect
              </Button>
              <Button className="gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => sendTest("whatsapp")} disabled={testing}>
                {testing ? <Loader2 className="size-4 animate-spin" /> : <MessageSquarePlus className="size-4" />}
                Run a test message
              </Button>
              {!data.whatsapp.real && fbReady && (
                <Button variant="outline" className="shrink whitespace-normal gap-2 bg-card" onClick={connectWithFacebook}>
                  <FacebookIcon className="size-4" /> Reconnect with Facebook
                </Button>
              )}
              {!data.whatsapp.real && (
                <Button variant="outline" className="shrink whitespace-normal bg-card" onClick={() => setWizardOpen(true)}>
                  <ShieldCheck className="size-4" /> Upgrade to the real Meta connection
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {fbReady && (
                <div>
                  <Button className="gap-2 bg-[#1877F2] text-white hover:bg-[#1877F2]/90" onClick={connectWithFacebook}>
                    <FacebookIcon className="size-4.5" /> Connect with Facebook
                  </Button>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    Opens Meta's official dialog — Facebook Login for Business with WhatsApp Embedded Signup. Log in, pick your
                    WhatsApp Business Account and register your number; ShopFlow exchanges the credentials behind the scenes.
                  </p>
                </div>
              )}
              <div>
                <Button
                  variant={fbReady ? "outline" : "default"}
                  className={fbReady ? "gap-2 bg-card" : "gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90"}
                  onClick={() => setWizardOpen(true)}
                >
                  <ShieldCheck className="size-4" /> Connect WhatsApp (guided setup)
                </Button>
                <p className="mt-2 text-xs text-muted-foreground">
                  Prefer to paste credentials yourself? Check prerequisites → verify your access token and Phone Number ID with Meta → register the webhook.
                </p>
              </div>
            </div>
          )}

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
            <Badge className={`rounded-full border-transparent px-3 py-1 ${tgConnected ? "bg-canopy text-canopy-foreground" : "bg-marigold text-marigold-foreground"}`}>
              {tgConnected ? `Connected · @${data.telegram.botUsername ?? "bot"}` : "Not connected"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">{data.telegram.note}</p>

          {tgConnected && (
            <ChannelVisibility
              channel="telegram"
              enabled={data.telegram.enabled}
              connected={tgConnected}
              onToggle={(v) => toggleChannel("telegram", v)}
            />
          )}
          {tgError && <ErrorNote message={tgError} />}

          {tgConnected ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" className="bg-card" onClick={() => disconnect("disconnect_telegram")}>Disconnect</Button>
              <Button variant="outline" className="bg-card" onClick={() => sendTest("telegram")} disabled={testing}>
                <Send className="size-3.5" /> Run a test message
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Bot token (from @BotFather)</label>
                <div className="flex flex-wrap gap-2">
                  <Input
                    value={tgToken}
                    onChange={(e) => setTgToken(e.target.value)}
                    placeholder="123456789:AAH…"
                    type="password"
                    autoComplete="off"
                    className="min-w-0 flex-1"
                  />
                  <Button className="shrink bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={connectTelegram} disabled={tgBusy || !tgToken.trim()}>
                    {tgBusy ? (
                      <>
                        <Loader2 className="size-4 animate-spin" /> Verifying…
                      </>
                    ) : (
                      "Connect bot"
                    )}
                  </Button>
                </div>
              </div>
              {tgError && <ErrorNote message={tgError} />}
              <p className="rounded-xl bg-secondary px-4 py-3 text-xs leading-relaxed text-secondary-foreground">
                Message <strong>@BotFather</strong> on Telegram → /newbot → copy the token and paste it here. ShopFlow verifies the token with
                Telegram in real time, fills in the bot's username automatically, and registers the webhook so real customer messages reach your agent.
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Receiver webhook (secret-token verified)</label>
            <div className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2.5">
              <span className="min-w-0 flex-1 truncate font-mono text-xs">{data.telegram.webhookUrl}</span>
              <Button variant="ghost" size="icon" className="size-7" onClick={() => copy(data.telegram.webhookUrl, "Telegram webhook URL")} aria-label="Copy Telegram webhook URL">
                <Copy className="size-3.5" />
              </Button>
            </div>
            {!data.telegram.webhookReady && (
              <p className="text-xs text-muted-foreground">Open the app on its public domain once — Telegram webhooks need a public HTTPS address, and reconnecting then registers it automatically.</p>
            )}
          </div>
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

      <WhatsAppWizard
        open={wizardOpen}
        onOpenChange={setWizardOpen}
        onConnected={async () => {
          await refresh();
          await load();
        }}
        webhookUrl={data.whatsapp.webhookUrl}
        verifyToken={data.whatsapp.verifyToken}
      />
    </div>
  );
}
