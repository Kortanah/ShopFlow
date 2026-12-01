"use client";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Wordmark, LogoMark, IlloBuildShop, IlloConnectChat, IlloAgentReply, BotMascot } from "@/components/brand";
import { ThemeToggle } from "@/components/views/app-shell";
import { useSession } from "@/components/session";
import { navigate } from "@/lib/router";
import { useState } from "react";
import { ArrowRight, Bot, MessageCircle, MousePointerClick, ShieldCheck, Sparkles, Store, Zap } from "lucide-react";

export function LandingView() {
  const { user, shop } = useSession();
  // Where a signed-in visitor belongs — admins have no shop, owners without one are mid-onboarding.
  const home = user?.role === "admin" ? "/admin" : shop ? "/app" : user ? "/onboarding" : "/auth";
  const homeLabel = user?.role === "admin" ? "Open admin console" : shop ? "Open your dashboard" : user ? "Finish setting up" : "Sign in";

  // Smooth-scroll to a section; preventDefault keeps the hash router from treating "#how" as a route.
  const jump = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 md:px-6">
          <Wordmark size={34} />
          <nav className="ml-6 hidden items-center gap-6 text-sm font-medium text-muted-foreground md:flex" aria-label="Marketing">
            <a href="#how" onClick={jump("how")} className="hover:text-foreground">How it works</a>
            <a href="#agent" onClick={jump("agent")} className="hover:text-foreground">The agent</a>
            <a href="#products" onClick={jump("products")} className="hover:text-foreground">Storefront & agent</a>
            <button onClick={() => navigate("/docs")} className="hover:text-foreground">Docs</button>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Button variant="outline" size="sm" className="hidden lg:inline-flex" onClick={() => navigate("/s/marigold-market?from=landing")}>
              Demo shop
            </Button>
            {user ? (
              <Button
                size="sm"
                className="gap-2 bg-canopy text-canopy-foreground hover:bg-canopy/90"
                onClick={() => navigate(home)}
                title={user.email}
              >
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-canopy-foreground/25 text-[11px] font-bold uppercase">
                  {(user.name ?? user.email).slice(0, 1)}
                </span>
                <span className="max-w-28 truncate sm:max-w-44">{user.name ?? user.email}</span>
              </Button>
            ) : (
              <Button size="sm" className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={() => navigate("/auth")}>
                Sign in
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute -right-40 -top-24 size-[480px] rounded-full bg-marigold/15 blur-3xl" />
          <div className="pointer-events-none absolute -left-40 top-64 size-[420px] rounded-full bg-canopy/10 blur-3xl" />
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 md:px-6 lg:grid-cols-2 lg:py-20">
            <div>
              <Badge className="mb-5 gap-1.5 rounded-full bg-marigold px-3.5 py-1.5 text-[13px] font-semibold text-marigold-foreground hover:bg-marigold">
                <Sparkles className="size-3.5" /> Storefront + AI sales agent, on WhatsApp & Telegram
              </Badge>
              <h1 className="font-heading text-4xl font-extrabold leading-[1.06] tracking-tight sm:text-5xl lg:text-[3.4rem]">
                Turn WhatsApp & Telegram into a shop, run by an <span className="squiggle">AI agent</span>.
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
                ShopFlow gives your business two tools that click together: a <strong className="text-foreground">Storefront</strong> — a tiny
                website that sells as an installable app — and a <strong className="text-foreground">Sales Agent</strong> that answers customers
                on WhatsApp & Telegram, checks stock, takes orders and calls you when it matters. Start with one, or run both.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Button size="lg" className="gap-2 bg-canopy text-canopy-foreground shadow-chunky hover:bg-canopy/90" onClick={() => navigate(home)}>
                  {user ? homeLabel : "Build your shop"} <ArrowRight className="size-4" />
                </Button>
                <Button size="lg" variant="outline" className="gap-2 bg-card shadow-chunky" onClick={() => navigate("/s/marigold-market?from=landing")}>
                  <Store className="size-4" /> Peek at a live mini shop
                </Button>
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-4 text-canopy" /> Free to try, no card</span>
                <span className="inline-flex items-center gap-1.5"><Zap className="size-4 text-canopy" /> Set up in 3 steps</span>
                <span className="inline-flex items-center gap-1.5"><MessageCircle className="size-4 text-canopy" /> Works with your number</span>
              </div>
            </div>

            {/* Hero visual */}
            <HeroVisual />
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-16 border-t bg-card/60">
          <div className="mx-auto max-w-6xl px-4 py-16 md:px-6">
            <p className="text-sm font-bold uppercase tracking-widest text-canopy">How it works</p>
            <h2 className="mt-2 font-heading text-3xl font-bold tracking-tight sm:text-4xl">From stall to smart shop in an afternoon</h2>
            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {[
                {
                  illo: <IlloBuildShop className="h-36 w-full" />,
                  title: "1 · Build your mini shop",
                  body: "Add products, photos and prices. Get a mobile-first mini site with an “Order on WhatsApp” button — no domain, no code.",
                },
                {
                  illo: <IlloConnectChat className="h-36 w-full" />,
                  title: "2 · Connect your channels",
                  body: "Link your WhatsApp Business number and a Telegram bot. Customers keep chatting where they already are — no new app to install.",
                },
                {
                  illo: <IlloAgentReply className="h-36 w-full" />,
                  title: "3 · Switch on the agent",
                  body: "Teach it your facts, FAQ and rules. It answers, sells and checks stock 24/7 — and flags a chat “Needs you” when a human should step in.",
                },
              ].map((s) => (
                <article key={s.title} className="rounded-3xl border-2 bg-background p-6 shadow-chunky transition-transform hover:-translate-y-1">
                  <div className="mb-4">{s.illo}</div>
                  <h3 className="font-heading text-lg font-bold">{s.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Agent behavior */}
        <section id="agent" className="scroll-mt-16 border-t">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 md:px-6 lg:grid-cols-2">
            <div>
              <p className="text-sm font-bold uppercase tracking-widest text-canopy">The agent</p>
              <h2 className="mt-2 font-heading text-3xl font-bold tracking-tight sm:text-4xl">A shopkeeper who knows when to call the boss</h2>
              <p className="mt-4 leading-relaxed text-muted-foreground">
                Every message is answered using your own business info, catalog, FAQ — even live stock from a Google
                Sheet. And the agent is honest about its limits: when it can't help, it doesn't guess.
              </p>
              <ul className="mt-6 space-y-3">
                {[
                  { icon: <MessageCircle className="size-4" />, text: "Answers questions and shows products from your catalog" },
                  { icon: <Zap className="size-4" />, text: "Takes orders, checks stock, writes order rows to Sheets" },
                  { icon: <MousePointerClick className="size-4" />, text: "Marks a chat “Needs you” and stays silent until you're back" },
                  { icon: <Sparkles className="size-4" />, text: "You train it in plain words — facts, FAQ and hand-off rules" },
                ].map((li) => (
                  <li key={li.text} className="flex items-start gap-3 text-sm font-medium">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-canopy/10 text-canopy">{li.icon}</span>
                    {li.text}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-3xl border-2 bg-card p-6 shadow-lift">
              <div className="mb-4 flex items-center gap-3">
                <BotMascot size={64} mood="happy" />
                <div>
                  <p className="font-heading font-bold">Hand-off rules</p>
                  <p className="text-xs text-muted-foreground">"Let me get the owner for you."</p>
                </div>
              </div>
              <div className="space-y-2.5 text-sm">
                {[
                  ["_customer asks for a human", "→ hand off"],
                  ["customer is upset or complains", "→ hand off"],
                  ["question isn't in your info", "→ hand off"],
                  ["order is unusual (>$150, refunds)", "→ hand off"],
                  ["everything else", "→ agent handles it"],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-3 rounded-xl border bg-background px-4 py-2.5">
                    <span className="text-muted-foreground">{k.replace("_", "")}</span>
                    <span className={`font-bold ${v.includes("agent") ? "text-canopy" : "text-marigold-foreground"}`}>{v}</span>
                  </div>
                ))}
              </div>
              <p className="mt-4 rounded-xl bg-secondary px-4 py-3 text-xs leading-relaxed text-secondary-foreground">
                You can take over any chat at any time with one switch — and hand it back when you're done.
              </p>
            </div>
          </div>
        </section>

        {/* Two products, one shop */}
        <section id="products" className="scroll-mt-16 border-t bg-card/60">
          <div className="mx-auto max-w-6xl px-4 py-16 md:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-bold uppercase tracking-widest text-canopy">Two products, one shop</p>
              <h2 className="mt-2 font-heading text-3xl font-bold tracking-tight sm:text-4xl">Start with what you need — they're better together</h2>
              <p className="mt-3 text-muted-foreground">
                Some owners just want a website that sells. Some just want the agent. Most end up with both, because
                each one feeds the other.
              </p>
            </div>
            <div className="mt-10 grid gap-6 lg:grid-cols-2">
              <article className="rounded-3xl border-2 bg-background p-7 shadow-chunky transition-transform hover:-translate-y-1">
                <span className="mb-4 grid size-11 place-items-center rounded-2xl bg-canopy text-canopy-foreground"><Store className="size-5" /></span>
                <h3 className="font-heading text-xl font-bold">ShopFlow Storefront</h3>
                <p className="mt-1.5 text-sm font-semibold text-canopy">Your shop's own mini website — installable as an app</p>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  Products, photos, prices and your branding on a fast mobile-first page at your own web address.
                  Customers browse, swipe photos, and order in the app or on WhatsApp — and can install the shop on
                  their home screen with your logo as the icon.
                </p>
                <ul className="mt-4 space-y-1.5 text-sm text-muted-foreground">
                  <li>· Live inventory — sold-out items hide themselves</li>
                  <li>· One-tap ordering with real payment methods</li>
                  <li>· Works as an app on Android, iPhone and Windows</li>
                </ul>
              </article>
              <article className="rounded-3xl border-2 bg-background p-7 shadow-chunky transition-transform hover:-translate-y-1">
                <span className="mb-4 grid size-11 place-items-center rounded-2xl bg-marigold text-marigold-foreground"><Bot className="size-5" /></span>
                <h3 className="font-heading text-xl font-bold">ShopFlow Sales Agent</h3>
                <p className="mt-1.5 text-sm font-semibold text-canopy">Your AI shopkeeper on WhatsApp & Telegram</p>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  Trained on your facts, FAQ and rules, it answers customers instantly, quotes live stock, takes
                  orders — and hands the chat to you the moment a human genuinely matters.
                </p>
                <ul className="mt-4 space-y-1.5 text-sm text-muted-foreground">
                  <li>· 24/7 replies on the channels customers already use</li>
                  <li>· Knows your catalog and inventory</li>
                  <li>· Honest hand-offs — it never guesses</li>
                </ul>
              </article>
            </div>
            <p className="mx-auto mt-8 max-w-2xl rounded-2xl border-2 bg-background px-5 py-4 text-center text-sm leading-relaxed text-muted-foreground shadow-chunky">
              <strong className="text-foreground">Better together:</strong> orders taken by the agent update the Storefront's
              inventory, and the Storefront's catalog is exactly what the agent sells from. One shop, two engines.
            </p>
          </div>
        </section>

        {/* CTA */}
        <section className="border-t">
          <div className="mx-auto max-w-6xl px-4 py-16 md:px-6">
            <div className="relative overflow-hidden rounded-[2.5rem] bg-canopy px-6 py-14 text-center text-canopy-foreground shadow-lift md:px-12">
              <div className="pointer-events-none absolute -left-16 -top-16 size-64 rounded-full bg-marigold/25 blur-2xl" />
              <div className="pointer-events-none absolute -bottom-20 -right-10 size-72 rounded-full bg-marigold/20 blur-2xl" />
              <BotMascot size={110} mood="wave" className="mx-auto mb-4" />
              <h2 className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">Your shop never sleeps. Now you don't have to either.</h2>
              <p className="mx-auto mt-3 max-w-xl text-canopy-foreground/85">
                Set up in 3 steps: business info, first products, WhatsApp number. The first coffee is on the agent.
              </p>
              <Button size="lg" className="mt-7 gap-2 bg-marigold text-marigold-foreground shadow-chunky hover:bg-marigold/90" onClick={() => navigate(home)}>
                {user ? "Open ShopFlow" : "Start free with ShopFlow"} <ArrowRight className="size-4" />
              </Button>
              <p className="mt-4 text-xs text-canopy-foreground/70">Live demo shop — real agent, real pipeline, real data.</p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="mt-auto border-t bg-sidebar">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 md:flex-row md:px-6">
          <div className="flex items-center gap-3">
            <LogoMark size={30} />
            <div>
              <p className="font-heading text-sm font-bold">ShopFlow</p>
              <p className="text-xs text-muted-foreground">Market stall meets control room.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-5 text-sm text-muted-foreground">
            <button className="hover:text-foreground" onClick={() => navigate(user ? home : "/auth")}>{user ? homeLabel : "Sign in"}</button>
            <button className="hover:text-foreground" onClick={() => navigate("/docs")}>Documentation</button>
            <button className="hover:text-foreground" onClick={() => navigate("/s/marigold-market?from=landing")}>Demo shop</button>
            <span>Demo build · {new Date().getFullYear()}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function HeroVisual() {
  const [imgOk, setImgOk] = useState(true);
  return (
    <div className="relative">
      <div className="overflow-hidden rounded-[2rem] border-2 shadow-lift">
        {imgOk ? (
           
          <img
            src="/demo/hero-shop-phone.jpg"
            alt="A phone showing a WhatsApp-style shop chat floating over a warm market stall"
            className="aspect-[4/3] w-full object-cover"
            onError={() => setImgOk(false)}
          />
        ) : (
          <div className="grid aspect-[4/3] w-full place-items-center bg-canopy/90" aria-hidden="true">
            <div className="text-center">
              <BotMascot size={130} mood="wave" />
              <p className="mt-3 font-heading text-xl font-bold text-canopy-foreground">Meet your AI shopkeeper</p>
            </div>
          </div>
        )}
      </div>
      {/* floating chips */}
      <div className="absolute -left-3 top-8 rotate-[-4deg] rounded-2xl border-2 bg-card px-3.5 py-2 text-xs font-semibold shadow-chunky sm:-left-6">
        🍞 Order taken — $17.50
      </div>
      <div className="absolute -right-2 top-1/3 rotate-[3deg] rounded-2xl border-2 bg-marigold px-3.5 py-2 text-xs font-bold text-marigold-foreground shadow-chunky sm:-right-4">
        Needs you · Priya asked for a human
      </div>
      <div className="absolute -bottom-3 left-10 rotate-[2deg] rounded-2xl border-2 bg-card px-3.5 py-2 text-xs font-semibold shadow-chunky">
        Stock checked in Google Sheets ✓
      </div>
    </div>
  );
}
