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
  Phone,
  PlugZap,
  RefreshCw,
  Send,
  ShieldCheck,
  Table2,
  XCircle,
} from "lucide-react";

type IntegrationData = {
  whatsapp: {
    status: string;
    number: string | null;
    enabled: boolean;
    real: boolean;
    webhookUrl: string | null;
    webhookReady: boolean;
    verifyToken: string;
    appId: string | null;
    tokenExpiresAt: string | null;
    tokenDaysLeft: number | null;
    subscribedAt: string | null;
    lifecycleNote: string | null;
    credentials: { tokenSet: boolean; phoneIdSet: boolean; appSecretSet: boolean; verifyTokenSet: boolean };
    note: string;
  };
  telegram: {
    status: string;
    botUsername: string | null;
    tokenSet: boolean;
    enabled: boolean;
    webhookUrl: string | null;
    webhookReady: boolean;
    note: string;
  };
  sheets: { id: string; name: string; rows: number; status: string; note: string }[];
  recentEvents: { id: string; channel: string; providerMessageId: string; status: string; error: string | null; receivedAt: string }[];
  recentOutbound: { id: string; provider: string; state: string; error: string | null; body: string; createdAt: string }[];
};

type SheetData = { id: string; name: string; columns: string[]; rows: string[][] };

type TgCheckResponse = {
  ok: boolean;
  error?: string;
  bot?: { username: string };
  webhook?: { url: string; pendingUpdates: number; lastErrorMessage: string | null };
  knownChats?: { id: string; name: string }[];
};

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

/** Inline action feedback — green with a tick on success, red with a cross on failure. */
function StatusLine({ state, children }: { state: "ok" | "error"; children: React.ReactNode }) {
  const ok = state === "ok";
  return (
    <p
      role="status"
      className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[13px] font-medium leading-relaxed ${
        ok ? "border-canopy/30 bg-canopy/10 text-canopy" : "border-destructive/30 bg-destructive/10 text-destructive"
      }`}
    >
      {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <XCircle className="mt-0.5 size-4 shrink-0" />}
      <span>{children}</span>
    </p>
  );
}

/** Runs Meta's exact webhook validation from the server — proves the handshake passes BEFORE the owner pastes anything into Meta. Green ✓ / red ✗ with the precise reason. */
function WebhookSelfCheck({ webhookUrl }: { webhookUrl: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  async function run() {
    setBusy(true);
    setResult(null);
    try {
      const res = await api.get<{ ok: boolean; message: string }>(`/api/integrations/whatsapp/webhook-check?url=${encodeURIComponent(webhookUrl)}`);
      setResult(res);
    } catch (err) {
      setResult({ ok: false, message: err instanceof ApiError ? err.message : "✗ The check could not run — try again in a moment." });
    } finally {
      setBusy(false);
    }
  }

  if (!webhookUrl.startsWith("http")) return null;
  return (
    <div className="space-y-2">
      <Button variant="outline" className="w-full" onClick={run} disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
        {busy ? "Running Meta's validation…" : "Validate webhook — the exact check Meta runs"}
      </Button>
      {result && <StatusLine state={result.ok ? "ok" : "error"}>{result.message}</StatusLine>}
    </div>
  );
}

/** One credential/requirement row — green tick when present, red cross when missing. */
function HealthRow({ ok, label, hint }: { ok: boolean; label: string; hint?: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border bg-background px-3 py-2">
      {ok ? <CheckCircle2 className="size-4 shrink-0 text-canopy" /> : <XCircle className="size-4 shrink-0 text-destructive" />}
      <span className={`min-w-0 flex-1 text-[13px] font-medium ${ok ? "" : "text-muted-foreground"}`}>{label}</span>
      {hint && !ok && <span className="hidden min-w-0 truncate text-[11px] text-muted-foreground sm:block">{hint}</span>}
    </div>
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
  const [lifecycleSteps, setLifecycleSteps] = useState<{ key: string; ok: boolean; message: string }[]>([]);

  async function verify() {
    setError("");
    if (!accessToken.trim()) return setError("Paste your WhatsApp access token first — see step 2 of the checklist.");
    if (!phoneNumberId.trim()) return setError("Enter the Phone Number ID — the numeric ID under WhatsApp → API Setup in your Meta app.");
    if (!appSecret.trim()) return setError("The App Secret is required — Meta signs every webhook with it. Find it in Meta App Settings → Basic.");
    setBusy(true);
    try {
      const res = await api.patch<{ lifecycle?: { ok: boolean; steps: { key: string; ok: boolean; message: string }[] } | null }>("/api/shop", {
        action: "connect_whatsapp_real",
        accessToken: accessToken.trim(),
        phoneNumberId: phoneNumberId.trim(),
        wabaId: wabaId.trim() || undefined,
        appSecret: appSecret.trim() || undefined,
      });
      setLifecycleSteps(res.lifecycle?.steps ?? []);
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
    setLifecycleSteps([]);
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
                  <label className="text-xs font-semibold">App secret *</label>
                  <Input value={appSecret} onChange={(e) => setAppSecret(e.target.value)} type="password" autoComplete="off" placeholder="required — webhook security" />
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
                <strong> messages</strong> field. Keep ShopFlow open on this public address while you press <strong>Verify and save</strong> — Meta must reach it within seconds.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 space-y-2.5">
              {lifecycleSteps.length > 0 && (
                <div className="space-y-1.5">
                  {lifecycleSteps.map((s) => (
                    <StatusLine key={s.key} state={s.ok ? "ok" : "error"}>{s.message}</StatusLine>
                  ))}
                </div>
              )}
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
              <WebhookSelfCheck webhookUrl={webhookUrl} />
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
  const [tgToken, setTgToken] = useState("");
  const [tgBusy, setTgBusy] = useState(false);
  const [tgError, setTgError] = useState("");
  const [waError, setWaError] = useState("");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [fbReady, setFbReady] = useState(false);
  // completing an existing connection with the missing App Secret
  const [waSecret, setWaSecret] = useState("");
  const [waSecretBusy, setWaSecretBusy] = useState(false);
  const [waSecretResult, setWaSecretResult] = useState<{ ok: boolean; message: string } | null>(null);
  // real WhatsApp test send
  const [waTestTo, setWaTestTo] = useState("");
  const [waTestBusy, setWaTestBusy] = useState(false);
  const [waTestResult, setWaTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  // connection health check & self-repair
  const [waFixBusy, setWaFixBusy] = useState(false);
  const [waFixSteps, setWaFixSteps] = useState<{ key: string; ok: boolean; message: string }[] | null>(null);
  // real Telegram check + test send
  const [tgCheckBusy, setTgCheckBusy] = useState(false);
  const [tgCheckResult, setTgCheckResult] = useState<{
    ok: boolean;
    message: string;
    webhookUrl?: string;
    pending?: number;
    lastError?: string | null;
    chats?: { id: string; name: string }[];
  } | null>(null);
  const [tgSendBusy, setTgSendBusy] = useState<string | null>(null);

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

  /** Store the App Secret on an already-connected shop — unlocks webhook signature checks. */
  async function saveAppSecret() {
    setWaSecretResult(null);
    if (!waSecret.trim()) {
      setWaSecretResult({ ok: false, message: "Paste the App Secret from Meta App Settings → Basic first." });
      return;
    }
    setWaSecretBusy(true);
    try {
      await api.patch("/api/shop", { action: "add_whatsapp_app_secret", appSecret: waSecret.trim() });
      setWaSecret("");
      await load();
      setWaSecretResult({ ok: true, message: "App Secret saved — incoming WhatsApp messages are now authenticated, and the agent answers them." });
    } catch (e) {
      setWaSecretResult({ ok: false, message: e instanceof ApiError ? e.message : "Could not save the App Secret — try again." });
    } finally {
      setWaSecretBusy(false);
    }
  }

  /** Check & repair the Meta connection: extend short-lived tokens, subscribe webhooks. */
  async function runLifecycleCheck() {
    setWaFixBusy(true);
    setWaFixSteps(null);
    try {
      const res = await api.post<{ ok: boolean; steps: { key: string; ok: boolean; message: string }[] }>("/api/integrations", {
        action: "wa_lifecycle",
      });
      setWaFixSteps(res.steps);
      await load();
    } catch (e) {
      const body = e instanceof ApiError ? (e.body as { steps?: { key: string; ok: boolean; message: string }[] } | undefined) : undefined;
      setWaFixSteps(body?.steps ?? [{ key: "error", ok: false, message: e instanceof ApiError ? e.message : "The check could not run — try again." }]);
      await load();
    } finally {
      setWaFixBusy(false);
    }
  }

  /** REAL WhatsApp delivery test — sends an actual message through the shop's Meta credentials. */
  async function waTestSend() {
    setWaTestBusy(true);
    setWaTestResult(null);
    try {
      const res = await api.post<{ ok: boolean; providerMessageId?: string; error?: string }>("/api/integrations", {
        action: "wa_test_send",
        to: waTestTo,
      });
      if (res.ok) {
        setWaTestResult({ ok: true, message: `Delivered to Meta${res.providerMessageId ? ` (message id ${res.providerMessageId.slice(-12)})` : ""}. Open WhatsApp on that phone, reply to the message, and your agent will answer it — that reply loop is the live end-to-end test.` });
        void load();
      } else {
        setWaTestResult({ ok: false, message: res.error ?? "Meta refused the message — check the credentials." });
      }
    } catch (e) {
      setWaTestResult({ ok: false, message: e instanceof ApiError ? e.message : "Could not reach Meta — check the connection and try again." });
    } finally {
      setWaTestBusy(false);
    }
  }

  /** REAL Telegram connection check — talks to the actual Telegram API. */
  async function tgCheck() {
    setTgCheckBusy(true);
    setTgCheckResult(null);
    try {
      const res = await api.post<TgCheckResponse>("/api/integrations", { action: "tg_check" });
      if (res.ok) {
        const hookUrl = res.webhook?.url ? "registered" : "NOT registered — reconnect the bot to register it";
        setTgCheckResult({
          ok: true,
          message: `@${res.bot?.username ?? "bot"} verified. Webhook: ${hookUrl}.`,
          webhookUrl: res.webhook?.url || undefined,
          pending: res.webhook?.pendingUpdates,
          lastError: res.webhook?.lastErrorMessage,
          chats: res.knownChats ?? [],
        });
      } else {
        setTgCheckResult({ ok: false, message: res.error ?? "Telegram rejected the check — reconnect the bot." });
      }
    } catch (e) {
      setTgCheckResult({ ok: false, message: e instanceof ApiError ? e.message : "Could not reach Telegram." });
    } finally {
      setTgCheckBusy(false);
    }
  }

  /** REAL Telegram delivery test — sends a message to a chat that messaged the bot. */
  async function tgTestSend(chatId: string) {
    setTgSendBusy(chatId);
    try {
      const res = await api.post<{ ok: boolean; error?: string }>("/api/integrations", {
        action: "tg_test_send",
        chatId,
        text: "Hi! This is a real delivery test from your ShopFlow agent. Reply to it and the agent will answer.",
      });
      if (res.ok) {
        toast.success("Real message delivered — reply to it in Telegram to test the agent");
        void load();
      } else {
        toast.error(res.error ?? "Telegram refused the message");
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not reach Telegram");
    } finally {
      setTgSendBusy(null);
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

  const tgConnected = data.telegram.status === "connected";
  const bothHidden = !data.whatsapp.enabled && !data.telegram.enabled;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold">Integrations</h2>
        <p className="text-sm text-muted-foreground">Where your data comes from and where the agent can act.</p>
      </div>

      {bothHidden && (
        <p className="rounded-2xl border border-marigold/40 bg-marigold/15 px-4 py-3 text-sm font-medium text-marigold-foreground dark:text-marigold">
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
            <Badge
              className={`rounded-full border-transparent px-3 py-1 ${
                data.whatsapp.status === "connected" && data.whatsapp.real
                  ? "bg-canopy text-canopy-foreground"
                  : data.whatsapp.status === "pending"
                    ? "bg-marigold text-marigold-foreground"
                    : "bg-secondary text-secondary-foreground"
              }`}
            >
              {data.whatsapp.status === "connected" && data.whatsapp.real
                ? "Live · Meta Cloud API"
                : data.whatsapp.status === "pending"
                  ? "Setup incomplete"
                  : "Not connected"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">{data.whatsapp.note}</p>

          {(data.whatsapp.status !== "disconnected") && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Connection health</p>
              <HealthRow ok={data.whatsapp.credentials.tokenSet} label="Access token" hint="Meta Business Settings → System users" />
              <HealthRow ok={data.whatsapp.credentials.phoneIdSet} label="Phone number ID" hint="Meta app → WhatsApp → API Setup" />
              <HealthRow
                ok={data.whatsapp.credentials.tokenSet && (data.whatsapp.tokenDaysLeft === null || data.whatsapp.tokenDaysLeft > 7)}
                label={
                  data.whatsapp.tokenDaysLeft === null
                    ? "Token lifetime — long-lived"
                    : data.whatsapp.tokenDaysLeft > 0
                      ? `Token lifetime — expires in ${data.whatsapp.tokenDaysLeft} day${data.whatsapp.tokenDaysLeft === 1 ? "" : "s"}`
                      : "Token lifetime — EXPIRED"
                }
                hint="short-lived tokens are extended automatically when the App Secret is stored"
              />
              <HealthRow ok={Boolean(data.whatsapp.subscribedAt)} label="Webhook subscription active" hint="set up automatically — press Check & repair if missing" />
              <HealthRow ok={data.whatsapp.credentials.appSecretSet} label="App secret (webhook signature)" hint="Meta app → Settings → Basic" />
              <HealthRow ok={data.whatsapp.credentials.verifyTokenSet} label="Webhook verify token" />
              <HealthRow ok={data.whatsapp.webhookReady} label="Public HTTPS webhook reachable" hint="open this page on its public domain once" />
            </div>
          )}

          {(data.whatsapp.status !== "disconnected") && data.whatsapp.lifecycleNote && (
            <StatusLine state={data.whatsapp.lifecycleNote.startsWith("Connection verified") ? "ok" : "error"}>{data.whatsapp.lifecycleNote}</StatusLine>
          )}

          {(data.whatsapp.status !== "disconnected") && data.whatsapp.credentials.tokenSet && (
            <div className="space-y-2">
              <Button variant="outline" className="gap-2 bg-card" onClick={runLifecycleCheck} disabled={waFixBusy}>
                {waFixBusy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                Check &amp; repair connection
              </Button>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Talks to the real Meta API: validates your token, exchanges a short-lived one for a long-lived token, and (re)subscribes your app to
                the WhatsApp Business Account so incoming messages reach the agent.
              </p>
              {waFixSteps && (
                <div className="space-y-1.5">
                  {waFixSteps.map((s) => (
                    <StatusLine key={s.key} state={s.ok ? "ok" : "error"}>{s.message}</StatusLine>
                  ))}
                </div>
              )}
            </div>
          )}

          {data.whatsapp.status !== "disconnected" && data.whatsapp.credentials.tokenSet && !data.whatsapp.credentials.appSecretSet && (
            <div className="space-y-2 rounded-2xl border-2 border-destructive/40 bg-destructive/5 p-3.5">
              <p className="text-sm font-bold text-destructive">One thing is missing: the App Secret</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Meta signs every incoming message with your App Secret. Without it, customer messages can't be authenticated — so the agent stays
                silent. Paste it from <strong>Meta App Settings → Basic → App secret</strong> (no need to touch the token).
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  value={waSecret}
                  onChange={(e) => setWaSecret(e.target.value)}
                  type="password"
                  autoComplete="off"
                  placeholder="32-character App secret"
                  className="min-w-0 flex-1 font-mono"
                />
                <Button className="bg-canopy text-canopy-foreground hover:bg-canopy/90" disabled={waSecretBusy} onClick={saveAppSecret}>
                  {waSecretBusy ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} Save & secure
                </Button>
              </div>
              {waSecretResult && <StatusLine state={waSecretResult.ok ? "ok" : "error"}>{waSecretResult.message}</StatusLine>}
            </div>
          )}

          {data.whatsapp.webhookUrl && (
            <div className="space-y-2">
              <label className="text-xs font-semibold">One-time setup in Meta — App Dashboard → WhatsApp → Configuration</label>
              <ol className="list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-muted-foreground">
                <li>Press <strong className="text-foreground">Validate webhook</strong> below — it runs the exact check Meta performs, so you know it will pass.</li>
                <li>Paste the <strong className="text-foreground">Callback URL</strong> and <strong className="text-foreground">Verify token</strong> below into Meta, then press Verify and save.</li>
                <li>Under <strong className="text-foreground">Webhook fields</strong>, subscribe to <span className="font-mono text-[11px]">messages</span>.</li>
                <li>While your Meta app is in <strong className="text-foreground">Development mode</strong>, add each test customer's number under WhatsApp → API Setup → <strong className="text-foreground">To</strong> — otherwise replies fail with #131030. Switching the app to Live removes that limit.</li>
                <li>Send your number a WhatsApp message — it appears in the inbox below and the agent replies.</li>
              </ol>
              <div className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2.5">
                <span className="min-w-0 flex-1 truncate font-mono text-xs">{data.whatsapp.webhookUrl}</span>
                <Button variant="ghost" size="icon" className="size-7" onClick={() => copy(data.whatsapp.webhookUrl!, "Callback URL")} aria-label="Copy callback URL">
                  <Copy className="size-3.5" />
                </Button>
              </div>
              <div className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2.5">
                <span className="min-w-0 flex-1 truncate font-mono text-xs">{data.whatsapp.verifyToken}</span>
                <Button variant="ghost" size="icon" className="size-7" onClick={() => copy(data.whatsapp.verifyToken, "Verify token")} aria-label="Copy verify token">
                  <Copy className="size-3.5" />
                </Button>
              </div>
              <WebhookSelfCheck webhookUrl={data.whatsapp.webhookUrl!} />
            </div>
          )}

          {waError && <ErrorNote message={waError} />}

          {data.whatsapp.status === "connected" && data.whatsapp.real ? (
            <>
              <ChannelVisibility channel="whatsapp" enabled={data.whatsapp.enabled} connected onToggle={(v) => toggleChannel("whatsapp", v)} />
              <div className="space-y-2 rounded-2xl border bg-background p-3.5">
                <p className="text-sm font-bold">Real delivery test</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Sends one real WhatsApp message through your Meta credentials. Reply to it from that phone — the agent's answer is the end-to-end proof.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Input
                    value={waTestTo}
                    onChange={(e) => setWaTestTo(e.target.value)}
                    placeholder="Your own WhatsApp number, e.g. +233 24 123 4567"
                    inputMode="tel"
                    className="min-w-0 flex-1"
                  />
                  <Button className="shrink bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={waTestSend} disabled={waTestBusy || waTestTo.replace(/[^0-9]/g, "").length < 8}>
                    {waTestBusy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                    Send real test
                  </Button>
                </div>
                {waTestResult && <StatusLine state={waTestResult.ok ? "ok" : "error"}>{waTestResult.message}</StatusLine>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" className="bg-card" onClick={() => disconnect("disconnect_whatsapp")}>
                  Disconnect
                </Button>
                {fbReady && (
                  <Button variant="outline" className="shrink whitespace-normal gap-2 bg-card" onClick={connectWithFacebook}>
                    <FacebookIcon className="size-4" /> Reconnect with Facebook
                  </Button>
                )}
                <Button variant="outline" className="shrink whitespace-normal bg-card" onClick={() => setWizardOpen(true)}>
                  <ShieldCheck className="size-4" /> Update credentials
                </Button>
              </div>
            </>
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
                  <ShieldCheck className="size-4" /> Finish the connection (guided setup)
                </Button>
                <p className="mt-2 text-xs text-muted-foreground">
                  Paste your access token, Phone Number ID and App secret → ShopFlow verifies them with Meta in real time → register the webhook shown above.
                </p>
              </div>
            </div>
          )}

          {/* Recent events */}
          <div className="rounded-2xl border bg-background p-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold"><RefreshCw className="size-3" /> Durable webhook inbox (last 8)</p>
            <div className="thin-scroll max-h-40 space-y-1 overflow-y-auto">
              {data.recentEvents.map((e) => (
                <div key={e.id} className="rounded-lg bg-card px-3 py-1.5 text-[11px]">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className={`rounded-full px-2 py-0 text-[10px] ${e.status === "processed" ? "text-canopy" : e.status === "failed" ? "text-destructive" : ""}`}>{e.status}</Badge>
                    <Badge variant="outline" className="rounded-full px-2 py-0 text-[10px] capitalize">{e.channel}</Badge>
                    <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground">{e.providerMessageId}</span>
                    <span className="text-muted-foreground">{timeAgo(e.receivedAt)}</span>
                  </div>
                  {e.error && <p className="mt-1 text-[11px] font-medium leading-relaxed text-destructive">{e.error}</p>}
                </div>
              ))}
              {data.recentEvents.length === 0 && <p className="py-3 text-center text-xs text-muted-foreground">No webhook events yet — message your WhatsApp number and they appear here instantly.</p>}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Telegram */}
      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2.5 font-heading text-base">
              <span className="grid size-9 place-items-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400"><TelegramIcon /></span>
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
            <>
              <ChannelVisibility channel="telegram" enabled={data.telegram.enabled} connected onToggle={(v) => toggleChannel("telegram", v)} />
              <div className="space-y-2 rounded-2xl border bg-background p-3.5">
                <p className="text-sm font-bold">Real connection check</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Asks the real Telegram API whether your bot is valid, whether the webhook is registered, and who has messaged it.
                </p>
                <Button variant="outline" className="bg-card" onClick={tgCheck} disabled={tgCheckBusy}>
                  {tgCheckBusy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                  Run real check
                </Button>
                {tgCheckResult && (
                  <div className="space-y-2">
                    <StatusLine state={tgCheckResult.ok ? "ok" : "error"}>{tgCheckResult.message}</StatusLine>
                    {tgCheckResult.ok && tgCheckResult.lastError && (
                      <StatusLine state="error">Telegram last webhook error: {tgCheckResult.lastError}</StatusLine>
                    )}
                    {tgCheckResult.ok && (tgCheckResult.chats?.length ?? 0) > 0 && (
                      <div className="space-y-1">
                        <p className="text-xs font-bold">Chats that already messaged your bot — send a real test:</p>
                        {tgCheckResult.chats!.map((c) => (
                          <div key={c.id} className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2 text-xs">
                            <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                            <span className="shrink-0 font-mono text-muted-foreground">{c.id}</span>
                            <Button size="sm" variant="outline" className="h-7 gap-1 bg-card" onClick={() => tgTestSend(c.id)} disabled={tgSendBusy !== null}>
                              {tgSendBusy === c.id ? <Loader2 className="size-3 animate-spin" /> : <Send className="size-3" />}
                              Send
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                    {tgCheckResult.ok && (tgCheckResult.chats?.length ?? 0) === 0 && (
                      <p className="text-xs text-muted-foreground">No chats yet — open your bot in Telegram and send it any message, then re-run the check.</p>
                    )}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" className="bg-card" onClick={() => disconnect("disconnect_telegram")}>Disconnect</Button>
              </div>
            </>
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
              <span className="min-w-0 flex-1 truncate font-mono text-xs">{data.telegram.webhookUrl ?? "(open this page on its public domain to get the webhook URL)"}</span>
              {data.telegram.webhookUrl && (
                <Button variant="ghost" size="icon" className="size-7" onClick={() => copy(data.telegram.webhookUrl!, "Telegram webhook URL")} aria-label="Copy Telegram webhook URL">
                  <Copy className="size-3.5" />
                </Button>
              )}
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
            <Badge className="rounded-full border-transparent bg-canopy px-3 py-1 text-canopy-foreground">Connected</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            The connector runs server-side only: flow nodes read live rows into the agent's context and append rows when tools fire.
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
            <span className="grid size-9 place-items-center rounded-xl bg-marigold/20 text-marigold-foreground dark:text-marigold"><Send className="size-4" /></span>
            Outbound delivery log
          </CardTitle>
        </CardHeader>
        <CardContent className="thin-scroll max-h-56 space-y-1 overflow-y-auto">
          {data.recentOutbound.map((o) => (
            <div key={o.id} className="rounded-xl border bg-background px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className={`rounded-full px-2 py-0 text-[10px] ${o.state === "read" || o.state === "delivered" ? "text-canopy" : o.state === "failed" ? "text-destructive" : ""}`}>{o.state}</Badge>
                <Badge variant="outline" className="rounded-full px-2 py-0 text-[10px]">{o.provider}</Badge>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{o.body}</span>
                <span className="shrink-0 text-muted-foreground">{timeAgo(o.createdAt)}</span>
              </div>
              {o.error && <p className="mt-1 font-medium text-destructive">{o.error}</p>}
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
        webhookUrl={data.whatsapp.webhookUrl ?? "(open this page on its public domain to get the webhook URL)"}
        verifyToken={data.whatsapp.verifyToken}
      />
    </div>
  );
}
