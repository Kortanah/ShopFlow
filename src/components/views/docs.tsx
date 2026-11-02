"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { BackButton } from "@/components/ui/back-button";
import { Badge } from "@/components/ui/badge";
import { Wordmark, BotMascot } from "@/components/brand";
import { ThemeToggle } from "@/components/views/app-shell";
import { useSession } from "@/components/session";
import { navigate } from "@/lib/router";
import {
  ArrowRight, AppWindow, BookOpen, Bot, CheckCircle2, ClipboardList, Cookie, Globe, Handshake, Inbox,
  MessageCircle, PlugZap, Send, ShieldCheck, Smartphone, Store, Table2, TriangleAlert, Workflow,
} from "lucide-react";

type Section = { id: string; label: string; icon: React.ReactNode };

const SECTIONS: Section[] = [
  { id: "overview", label: "What is ShopFlow", icon: <BookOpen className="size-4" /> },
  { id: "quickstart", label: "Quick start (3 steps)", icon: <CheckCircle2 className="size-4" /> },
  { id: "channels", label: "Channels: WhatsApp & Telegram", icon: <MessageCircle className="size-4" /> },
  { id: "meta-app", label: "Create an App with Meta", icon: <AppWindow className="size-4" /> },
  { id: "minishop", label: "Mini shop, subdomain & logo", icon: <Store className="size-4" /> },
  { id: "pwa", label: "Installable shop app (PWA)", icon: <Smartphone className="size-4" /> },
  { id: "agent", label: "The AI agent", icon: <Bot className="size-4" /> },
  { id: "flow", label: "Flow canvas & nodes", icon: <Workflow className="size-4" /> },
  { id: "inbox", label: "Inbox & take-over", icon: <Inbox className="size-4" /> },
  { id: "orders", label: "Orders", icon: <ClipboardList className="size-4" /> },
  { id: "integrations", label: "Google Sheets & more", icon: <Table2 className="size-4" /> },
  { id: "roles", label: "Roles & administration", icon: <ShieldCheck className="size-4" /> },
  { id: "data", label: "Data, rules & security", icon: <ShieldCheck className="size-4" /> },
  { id: "cookies", label: "Cookies & cache", icon: <Cookie className="size-4" /> },
  { id: "responsibilities", label: "Your checklist", icon: <CheckCircle2 className="size-4" /> },
  { id: "troubleshooting", label: "Troubleshooting & FAQ", icon: <TriangleAlert className="size-4" /> },
];

export function DocsView() {
  const [active, setActive] = useState("overview");
  const { user, shop } = useSession();
  // Signed-in readers go back to their app, not the marketing page.
  const home = user?.role === "admin" ? "/admin" : shop ? "/app" : user ? "/onboarding" : "/auth";
  const homeLabel = user?.role === "admin" ? "Open admin console" : shop ? "Open your dashboard" : user ? "Finish setting up" : "Build your shop";

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-80px 0px -60% 0px", threshold: 0 }
    );
    for (const s of SECTIONS) {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  function jump(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:gap-3 md:px-6">
          {!user && <BackButton to="/" label="Back to home" />}
          <button onClick={() => navigate("/")}>
            <Wordmark size={34} />
          </button>
          <Badge variant="outline" className="ml-2 hidden rounded-full bg-canopy/10 px-3 py-1 text-xs font-bold text-canopy sm:inline-flex">
            Documentation
          </Badge>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Button size="sm" className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => navigate(user ? home : "/auth")}>
              <span className="max-sm:hidden">{user ? homeLabel : "Build your shop"}</span>
              <span className="sm:hidden">{user ? "Open" : "Build"}</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 gap-10 px-4 py-10 md:px-6">
        {/* TOC sidebar */}
        <aside className="sticky top-24 hidden h-[calc(100vh-8rem)] w-60 shrink-0 overflow-y-auto lg:block">
          <p className="mb-3 px-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">On this page</p>
          <nav className="space-y-0.5" aria-label="Documentation sections">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                onClick={() => jump(s.id)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                  active === s.id ? "bg-canopy/10 font-bold text-canopy" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <span className={active === s.id ? "text-canopy" : "text-muted-foreground/70"}>{s.icon}</span>
                {s.label}
              </button>
            ))}
          </nav>
          <div className="mt-6 rounded-2xl border-2 bg-card p-4 text-center shadow-chunky">
            <BotMascot size={70} mood="happy" className="mx-auto" />
            <p className="mt-1 text-xs text-muted-foreground">Stuck? The in-app agent has a Test chat where you can try replies risk-free.</p>
          </div>
        </aside>

        {/* Content */}
        <article className="min-w-0 flex-1 space-y-14 pb-24">
          <div>
            <h1 className="font-heading text-4xl font-extrabold tracking-tight">How ShopFlow works</h1>
            <p className="mt-3 max-w-2xl text-lg leading-relaxed text-muted-foreground">
              The complete operating manual: every moving part, what <strong className="text-foreground">you</strong> need to do, and
              what the platform handles for you. Written for busy shop owners — no coding required.
            </p>
          </div>

          <Section id="overview" title="1 · What is ShopFlow" icon={<BookOpen className="size-5" />}>
            <P>
              ShopFlow turns chat apps into a sales channel. You get three connected things: a <strong>mini shop website</strong> at
              your own web address, an <strong>AI agent</strong> (your "AI shopkeeper") that answers customers on WhatsApp and
              Telegram, and an <strong>operations dashboard</strong> — a real-time inbox, an order board and integrations — where you
              stay in charge.
            </P>
            <P>
              The flow of a typical sale: a customer messages your number (or opens your mini shop and taps <em>Order on
              WhatsApp</em>). The message hits ShopFlow's webhook, is stored durably, and the agent answers using your business
              info, catalog, FAQ and connected Google Sheets. It can create orders and check stock on its own. The moment a
              conversation needs a human — a complaint, a refund, a question it can't answer — the agent flags it{" "}
              <strong>"Needs you"</strong> and stays silent until you hand it back.
            </P>
            <Callout tone="canopy" icon={<CheckCircle2 className="size-4" />}>
              Everything is configured visually — no code. The only things only you can do are the provider accounts: your Meta
              WhatsApp Business approval and (optionally) a Telegram bot from @BotFather.
            </Callout>
          </Section>

          <Section id="quickstart" title="2 · Quick start — 3 steps" icon={<CheckCircle2 className="size-5" />}>
            <P>
              Onboarding walks you through exactly three screens. You can redo any of them later from the dashboard.
            </P>
            <Steps
              items={[
                {
                  title: "Business profile",
                  body: "Shop name, tagline, about text, address and opening hours. Optionally upload your logo — it brands your mini shop and its app icon. This text becomes the agent's core knowledge, so write it like you'd explain to a new employee.",
                },
                {
                  title: "First products",
                  body: "Add 2–3 products with names, prices and categories. You can add photos, descriptions and stock later in the Shop builder. Prices follow the currency you pick at sign-up (or later in the Shop builder).",
                },
                {
                  title: "Connect channels",
                  body: "Both channels are optional. A WhatsApp Business number gives customers a working \"Order on WhatsApp\" button; a Telegram bot token (from @BotFather) is verified with Telegram in real time. Leave both empty to skip — the guided Meta Cloud API connection lives under Integrations → Connect WhatsApp.",
                },
              ]}
            />
            <P>
              When you finish, your mini shop is published and the agent goes on duty. The dashboard shows chats, orders and
              whether the agent is paused or answering.
            </P>
          </Section>

          <Section id="channels" title="3 · Channels: WhatsApp & Telegram" icon={<MessageCircle className="size-5" />}>
            <P>ShopFlow is channel-agnostic: the same agent, inbox and pipeline serve every connected channel. Customers never
              need an account — they just message you.</P>
            <H3>WhatsApp Business (Meta)</H3>
            <P>
              Production connections use the official WhatsApp Business Platform (Cloud API). What happens under the hood in
              ShopFlow: we expose a <strong>signature-verified webhook receiver</strong> at <code>/api/public/whatsapp/webhook</code>.
              Every inbound event is stored before processing (a durable inbox), keyed by the provider's message id so retries
              and duplicates never double-answer. Outbound replies are tracked with delivery states (sent → delivered → read).
            </P>
            <Bullets
              items={[
                "You provide: a WhatsApp Business number registered in Meta Business Manager. The guided connection (Integrations → Connect WhatsApp) verifies your Cloud API access token and Phone Number ID with Meta in real time, generates a per-shop verify token and shows you the exact callback URL for your Meta app's webhook configuration.",
                "Meta approval for a new business number can take time (often 1–3 days). Plan around it.",
                "First messages to customers who have never written to you must use an approved template; inside 24h of the customer's last message you can reply freely. This is a Meta rule, not a ShopFlow setting.",
                "Meta forwards webhooks to exactly one endpoint per number — in v1 one deployment serves one business number.",
              ]}
            />
            <H3>Telegram bot</H3>
            <P>
              Telegram is faster to set up — no approval queue. Create the bot yourself in two minutes:
            </P>
            <Steps
              items={[
                { title: "Open @BotFather in Telegram", body: "Send /newbot, follow the prompts and choose a display name plus a username ending in \"bot\" (e.g. MarigoldHelpBot)." },
                { title: "Copy the token", body: "BotFather replies with a token like 123456789:AAHx…. Keep it private — whoever holds it controls the bot." },
                { title: "Connect in ShopFlow", body: "Integrations → Telegram → paste the bot token → Connect bot. ShopFlow verifies it with Telegram's API, fills in the bot's username automatically, generates a per-shop webhook secret and registers the webhook when the app is on a public domain." },
              ]}
            />
            <Callout tone="marigold" icon={<Send className="size-4" />}>
              Sandbox note: without a live token, Telegram traffic runs through the same built-in simulator as WhatsApp — the
              agent, hand-offs and order creation all behave exactly as they would in production. With a real token, replies go
              straight to the customer's chat.
            </Callout>
          </Section>

          <Section id="meta-app" title="4 · Create an App with Meta" icon={<AppWindow className="size-5" />}>
            <P>
              Real WhatsApp connections run on Meta's WhatsApp Business Platform (Cloud API), and everything starts with an app
              on Meta's developer platform. Creating one is free. Two roles are involved: the <strong>platform admin</strong> creates
              the Meta app once — it carries the App ID, App secret and the Embedded Signup configuration — and every
              <strong> shop owner</strong> then connects their number through the official Facebook dialog, without ever touching a
              credential.
            </P>
            <H3>One-time: the platform admin creates the Meta app</H3>
            <Steps
              items={[
                { title: "Register as a developer", body: `At developers.facebook.com — free and instant. Log into your developer account and open developers.facebook.com/apps/creation.` },
                { title: "Enter app details", body: `Type your app's name and a contact email address, then click Next.` },
                { title: "Choose your use cases", body: `Use cases define what the app may do and pull in the required permissions automatically. Pick the one matching WhatsApp business messaging (or Other if it isn't listed). Incompatible use cases are greyed out, and a use case cannot be removed after creation — you can only add compatible ones later.` },
                { title: "Connect (or skip) a business portfolio", body: `A business portfolio bundles your Facebook Pages, WhatsApp numbers, ad accounts and catalogs. Attach a verified or unverified portfolio, create one on the spot, or choose "I don't want to connect a business portfolio yet" — one can be connected at any time during development.` },
                { title: "Review requirements, then go to the dashboard", body: `App Review is only required once people without a role on your app use it — i.e. real customers in production. Otherwise review the overview screen and click "Go to dashboard".` },
                { title: "Add products & switch on Embedded Signup", body: `Add the WhatsApp product plus Facebook Login for Business. WhatsApp → API Setup shows the Phone Number ID; App settings → Basic shows the App ID and App secret; Facebook Login for Business → Settings is where you create the configuration (the config ID) and allow your origin. Paste App ID, App secret and config ID into ShopFlow's admin panel — owners get the one-tap dialog automatically.` },
              ]}
            />
            <H3>Every shop owner: connect with one tap</H3>
            <P>
              With the platform configured, Integrations → WhatsApp shows <strong>Connect with Facebook</strong>. ShopFlow opens
              Meta's official OAuth dialog — Facebook Login for Business with WhatsApp Embedded Signup. The owner logs into
              Facebook, picks or creates their WhatsApp Business Account and registers their number inside Meta's own wizard.
              Meta then returns an authorization code to ShopFlow: the server exchanges it for a business access token, reads the
              WABA and phone number IDs, subscribes the app to that account's webhooks and flips the shop to
              <strong> connected</strong>.
            </P>
            <Callout tone="marigold" icon={<TriangleAlert className="size-4" />}>
              No platform Meta app configured — or prefer to do it by hand? The guided credential connection still works: paste
              an access token and Phone Number ID and ShopFlow verifies them against the Graph API in real time. And remember
              the app limit: at most 15 apps per developer unless they are attached to a verified business portfolio (archived
              apps count).
            </Callout>
          </Section>

          <Section id="minishop" title="5 · Mini shop, subdomain & logo" icon={<Store className="size-5" />}>
            <H3>Your own web address — permanent</H3>
            <P>
              Every shop gets a <strong>subdomain</strong> — <code>yourname.shopflow.app</code> — chosen once during onboarding.
              The name is checked live against the database: <strong>if it's taken, you must pick another one</strong> (we show
              free alternatives). The same name also drives the shop's path link <code>/s/yourname</code> and its PWA identity.
              <strong> Subdomains are permanent</strong>: owners can't rename them later anywhere in the app — if you ever truly
              need to move, only a ShopFlow platform admin can change it for you.
            </P>
            <H3>Your logo everywhere</H3>
            <P>
              Upload a square logo (PNG/JPG/WebP, auto-resized) in onboarding or the Shop builder. It's used as the mini shop
              header brand, the chat assistant avatar, the browser favicon and the installed app's icon. No logo? A friendly
              default mark is used instead.
            </P>
            <H3>What customers see</H3>
            <Bullets
              items={[
                "A mobile-first catalog with categories, photos, prices and live stock (sold-out items show a badge).",
                "One-tap Order on WhatsApp / Chat on Telegram buttons — each shows only for channels you've connected and enabled; the cart is pre-written into the message text.",
                "A built-in chat preview where visitors talk to the actual agent before committing.",
                "A Download-as-app button (see PWA below).",
              ]}
            />
          </Section>

          <Section id="pwa" title="6 · Installable shop app (PWA)" icon={<Smartphone className="size-5" />}>
            <P>
              Each mini shop is a full <strong>Progressive Web App</strong>. Customers tap <em>Download [shop name] as an app</em>
              on the mini shop and confirm the browser's install prompt; the shop lands on their home screen with your logo, its
              own name and splash color, and opens full-screen like a native app.
            </P>
            <Bullets
              items={[
                "iPhone (Safari): Share → Add to Home Screen. Android (Chrome): ⋮ → Install app. Desktop Chrome/Edge: install icon in the address bar.",
                "A service worker caches the shell, so the shop opens instantly and works on flaky connections; product data refreshes whenever the network returns.",
                "The manifest is generated per shop (/api/public/shop/[slug]/manifest) with your accent color and logo.",
              ]}
            />
          </Section>

          <Section id="agent" title="7 · The AI agent" icon={<Bot className="size-5" />}>
            <P>
              The agent is your AI shopkeeper. Its behavior comes from four things you control on the <strong>Agent brain</strong>{" "}
              page — plus the flow canvas (next section):
            </P>
            <Bullets
              items={[
                "Voice & tone: warm, playful, concise or formal — sets how replies feel.",
                "Business facts: free-form truths (delivery rules, payment methods, policies). The agent treats these as gospel.",
                "FAQ: question/answer pairs it quotes directly.",
                "Hand-off rules: the conditions under which it must stop and page you (refund requests, angry customers, big orders, anything outside its knowledge…).",
              ]}
            />
            <P>
              Tools: depending on your flow graph the agent can <code>check_stock</code>, <code>create_order</code>,{" "}
              <code>append_sheet_row</code> and <code>hand_off_to_owner</code>. Every reply carries a{" "}
              <strong>"why?" trace</strong> in the inbox — which knowledge it read, which tools it called and which model ran — so
              you can always see why it said what it said.
            </P>
            <H3>Test chat</H3>
            <P>
              At the bottom of the Agent brain page there's a Test chat. It runs the real agent with your real configuration but
              marks the conversation as a test — nothing there reaches customers. Use it after every change to tone, facts or
              flow.
            </P>
            <Callout tone="canopy" icon={<ShieldCheck className="size-4" />}>
              Honesty policy: the agent is instructed never to invent stock, prices or policies. If it isn't in the provided
              info, it hands off to you instead of guessing.
            </Callout>
          </Section>

          <Section id="flow" title="8 · Flow canvas & nodes" icon={<Workflow className="size-5" />}>
            <P>
              The Flow canvas is where you design the agent. Drag nodes onto the dotted canvas and connect the lines:{" "}
              <strong>knowledge nodes</strong> feed the agent's system prompt; <strong>action nodes</strong> become the tools it may
              call. Only nodes connected (directly or through chains) to the <strong>AI Agent</strong> node are active.
            </P>
            <Bullets
              items={[
                "Trigger: WhatsApp / Telegram message — the entry point.",
                "AI Agent — the brain; pick its model from the admin-approved list.",
                "Reply — sends the agent's answer on the customer's channel.",
                "Business Info / Product Catalog — inject your profile text and live catalog into context.",
                "Google Sheet: read — pulls rows from a connected sheet (e.g. today's stock) into context.",
                "Google Sheet: add row — appends a row when a tool fires (e.g. log every order).",
                "Create order — enables the create_order tool; matched products are reserved and stock decremented.",
                "Hand off to owner — enables the hand_off_to_owner tool (the \"Needs you\" state).",
              ]}
            />
            <P>
              Each node opens a configuration sidebar when clicked (which sheet, which mode, labels). Changes save to the flow
              graph and apply to the very next message — try them in Test chat.
            </P>
          </Section>

          <Section id="inbox" title="9 · Inbox & take-over" icon={<Inbox className="size-5" />}>
            <P>
              The inbox shows every conversation across channels with live status. A conversation is always in one of three
              states:
            </P>
            <Bullets
              items={[
                "Agent — the bot is answering automatically.",
                "Needs you — the agent handed off (banner shows the reason). It will not send another word until you act.",
                "You're replying — you took over with the switch; the agent is silent. Hand back when you're done and it resumes.",
              ]}
            />
            <P>
              You can take over any chat at any time with one switch — not just hand-offs. Unread counts, the hand-off reason and
              per-message delivery ticks keep you oriented. Use <em>Simulate a customer</em> to watch the pipeline work without
              touching a real phone.
            </P>
          </Section>

          <Section id="orders" title="10 · Orders" icon={<ClipboardList className="size-5" />}>
            <P>
              Orders arrive from two places: the agent creating them in chat (source WhatsApp/Telegram) and the mini shop cart
              (source Mini shop). The Order board is a <strong>table</strong> — search, filter by status, and click the{" "}
              <strong>arrow at the end of a row</strong> to slide open the full order sheet on the right: customer, channel,
              itemized lines, total, note and the status workflow.
            </P>
            <P>Status flow: <strong>New → Confirmed → Fulfilled</strong>, with <strong>Cancelled</strong> available at any point
              (and reversible back to New). Creating or confirming an order in chat decrements catalog stock automatically.</P>
          </Section>

          <Section id="integrations" title="11 · Google Sheets & integrations" icon={<Table2 className="size-5" />}>
            <P>
              The Integrations page is mission control for everything external: WhatsApp status + webhook URL, Telegram bot
              status, Google Sheets and the outbound delivery log.
            </P>
            <P>
              Google Sheets acts as live memory for the agent: flow nodes read rows into context (stock lists, price lists) and
              append rows when tools fire (order logs). In this sandbox the connector runs against a simulated workbook with the
              same server-side-only access pattern; in production it's the Google Sheets API behind the identical interface, and
              you'll be asked to approve the connection when the first sheet node runs.
            </P>
            <Callout tone="marigold" icon={<TriangleAlert className="size-4" />}>
              Webhook endpoints are signature-verified (WhatsApp: X-Hub-Signature-256 with your app secret; Telegram: per-shop
              secret token). Events that fail processing stay in the durable inbox and can be retried — nothing is silently
              dropped.
            </Callout>
          </Section>

          <Section id="roles" title="12 · Roles & administration" icon={<ShieldCheck className="size-5" />}>
            <Bullets
              items={[
                "Shop owner — that's you: runs exactly one shop, its channels, its agent and its data. Nobody else sees your rows.",
                "Customer — chats or shops without any account.",
                "Platform admin (developer) — a hidden, strictly guarded area at /admin that is never linked publicly. It manages users (roles, suspension), shops (publish state, deletion), platform-wide AI model configuration and the webhook event log.",
              ]}
            />
            <P>
              The AI model itself is chosen <strong>on the admin side</strong>: the developer sets the default model and the
              allow-list of models shops can pick from (Agent brain → AI Agent node). If a shop's configured model isn't on the
              list, the platform default is used automatically — so model access stays under central control.
            </P>
          </Section>

          <Section id="data" title="13 · Data, rules & security" icon={<ShieldCheck className="size-5" />}>
            <Bullets
              items={[
                "Postgres with row-level rules: every table carries policies so an owner's queries are scoped to their own shop; published shops and products are world-readable, everything else is private.",
                "Defense in depth: the same owner-scoping is enforced in every server function, so even a bug elsewhere can't leak another shop's rows.",
                "Idempotent, durable webhooks: raw payloads stored before processing, keyed by provider message id, safe under retries.",
                "Secrets (bot tokens, app secrets) live server-side only and are never sent to the browser.",
                "Sessions: httpOnly cookies, 30-day expiry, immediate revocation on suspension.",
              ]}
            />
          </Section>

          <Section id="cookies" title="14 · Cookies & cache" icon={<Cookie className="size-5" />}>
            <P>
              ShopFlow tells you plainly what it stores in your browser and why. Nothing is sold, shared or used for ad
              tracking — storage exists to keep you signed in and to make the app fast and forgiving on weak connections.
            </P>
            <Bullets
              items={[
                <><strong>Essential cookie — <code>sf_session</code></strong>: an httpOnly cookie (invisible to JavaScript, 30-day expiry) that keeps the shop owner signed in. It is revoked immediately on sign-out or suspension.</>,
                <><strong>Preference cookie — <code>sf_notice_ack</code></strong>: set when you dismiss the cookies &amp; cache notice, so it doesn't reappear on every visit (180 days, with a localStorage mirror for private browsing).</>,
                <><strong>Cart &amp; preference cache — localStorage</strong>: your mini-shop cart (<code>sf-cart-&lt;shop&gt;</code>) lives on the device, so a refresh or same-day revisit picks up exactly where you left off.</>,
                <><strong>Offline cache — service worker</strong>: the shop shell and product data are cached (<code>shopflow-*</code> caches) so the mini shop opens fast and keeps working offline. HTML always refreshes network-first and sensitive API responses are never cached.</>,
              ]}
            />
            <P>
              Clearing site data in your browser (or signing out) removes all of it — the app simply recreates what it needs
              on your next visit.
            </P>
          </Section>

          <Section id="responsibilities" title="15 · Your checklist — what only you can do" icon={<CheckCircle2 className="size-5" />}>
            <Bullets
              items={[
                "Provide the WhatsApp Business number and complete Meta's business verification (production only). Budget time for approval and template review.",
                "Create the Telegram bot via @BotFather if you want that channel, paste the token, and register the webhook URL once your ShopFlow deployment is on a public domain.",
                "Approve the Google Sheets connection when prompted (production).",
                "Keep business facts, FAQ, prices and stock current — the agent answers from exactly what you gave it.",
                "Pick a subdomain name that's still free, and a shop logo you own the rights to.",
                "Respond to 'Needs you' chats — the agent promises the customer a human will step in.",
              ]}
            />
            <Callout tone="canopy" icon={<Globe className="size-4" />}>
              Everything else — hosting, webhooks, retries, delivery tracking, the PWA, order capture — is ShopFlow's job.
            </Callout>
          </Section>

          <Section id="troubleshooting" title="16 · Troubleshooting & FAQ" icon={<TriangleAlert className="size-5" />}>
            <H3>The agent didn't reply</H3>
            <Bullets
              items={[
                "Is the agent paused? Check the switch on the dashboard.",
                "Is the conversation in 'Needs you' or 'You're replying'? The agent stays silent in both by design — hand the chat back.",
                "Is the channel actually connected? Integrations shows WhatsApp/Telegram status.",
                "Check Integrations → outbound log: 'failed' states mean provider delivery problems (e.g. a revoked Telegram token).",
              ]}
            />
            <H3>My subdomain name is taken</H3>
            <P>Subdomains are first-come, first-served and unique across the whole platform. Try adding your city, street or a
              word from your tagline — the onboarding screen suggests free alternatives as you type.</P>
            <H3>Can I run several shops?</H3>
            <P>v1 is one owner, one shop — built for small businesses. Multi-shop teams are on the roadmap.</P>
            <H3>Does the customer need an app?</H3>
            <P>No. Chat happens in their existing WhatsApp/Telegram; the mini shop is just a web page. Installing the PWA is
              optional convenience.</P>
            <div className="flex flex-wrap gap-3 pt-4">
              <Button size="lg" className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => navigate(user ? home : "/auth")}>
                {user ? homeLabel : "Start building"} <ArrowRight className="size-4" />
              </Button>
              <Button size="lg" variant="outline" className="bg-card" onClick={() => navigate("/s/marigold-market")}>
                Peek at the demo shop
              </Button>
            </div>
          </Section>
        </article>
      </main>

      <footer className="mt-auto border-t bg-sidebar">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-6 md:flex-row md:px-6">
          <p className="text-xs text-muted-foreground">ShopFlow documentation · market stall meets control room</p>
          <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => navigate(user ? home : "/")}>
            ← Back to shopflow
          </button>
        </div>
      </footer>
    </div>
  );
}

function Section({ id, title, icon, children }: { id: string; title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="flex items-center gap-2.5 font-heading text-2xl font-bold tracking-tight">
        <span className="grid size-9 place-items-center rounded-xl bg-canopy/10 text-canopy">{icon}</span>
        {title}
      </h2>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return <p className="max-w-3xl leading-relaxed text-muted-foreground">{children}</p>;
}

function H3({ children }: { children: React.ReactNode }) {
  return <h3 className="pt-2 font-heading text-lg font-bold">{children}</h3>;
}

function Bullets({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="max-w-3xl space-y-2.5">
      {items.map((it, i) => (
        <li key={i} className="flex items-start gap-2.5 rounded-2xl border bg-card px-4 py-3 text-sm leading-relaxed">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-canopy" />
          <span className="text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[12px] [&_strong]:text-foreground">{it}</span>
        </li>
      ))}
    </ul>
  );
}

function Steps({ items }: { items: { title: string; body: string }[] }) {
  return (
    <ol className="max-w-3xl space-y-3">
      {items.map((s, i) => (
        <li key={s.title} className="flex gap-4 rounded-2xl border-2 bg-card p-4 shadow-chunky">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-marigold font-heading text-sm font-bold text-marigold-foreground">{i + 1}</span>
          <div>
            <p className="font-heading font-bold">{s.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Callout({ tone, icon, children }: { tone: "canopy" | "marigold"; icon: React.ReactNode; children: React.ReactNode }) {
  const cls = tone === "canopy" ? "bg-canopy/10 text-canopy" : "bg-marigold/15 text-marigold-foreground";
  return (
    <div className={`flex max-w-3xl items-start gap-3 rounded-2xl px-4 py-3.5 text-sm leading-relaxed ${cls}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="[&_strong]:font-bold">{children}</span>
    </div>
  );
}
