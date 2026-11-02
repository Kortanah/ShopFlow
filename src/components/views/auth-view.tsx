"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { BackButton } from "@/components/ui/back-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Wordmark, BotMascot } from "@/components/brand";
import { useSession } from "@/components/session";
import { api, ApiError } from "@/lib/client";
import { navigate } from "@/lib/router";
import { toast } from "sonner";
import { Loader2, Mail, Sparkles } from "lucide-react";

export function AuthView() {
  const { setSession, refresh, user, shop, loading } = useSession();
  const [busy, setBusy] = useState<string | null>(null);

  // Signed-in users never see the sign-in page — send them straight where they belong.
  const home = user?.role === "admin" ? "/admin" : shop ? "/app" : "/onboarding";
  const redirecting = !!user && (user.role === "admin" || !!shop);

  useEffect(() => {
    if (!loading && redirecting) navigate(home);
  }, [loading, redirecting, home]);

  async function finish(provider: string) {
    await refresh();
    const me = await api.get<{ user: { role?: string } | null; shop: { onboardingDone: boolean } | null }>("/api/auth/me");
    toast.success(`Signed in ${provider === "google" ? "with Google (demo)" : ""} 👋`.replace("  ", " "));
    // Platform admins have no shop — send them straight to the hidden admin console.
    if (!me.shop && me.user?.role === "admin") navigate("/admin");
    else navigate(me.shop ? "/app" : "/onboarding");
  }

  async function submit(mode: "login" | "signup", form: FormData) {
    setBusy(mode);
    try {
      const payload = Object.fromEntries(form.entries());
      const res =
        mode === "login"
          ? await api.post<{ user: unknown }>("/api/auth/login", payload)
          : await api.post<{ user: unknown }>("/api/auth/signup", payload);
      setSession({ user: res.user as never, shop: null });
      await finish(mode);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  async function googleDemo() {
    setBusy("google");
    try {
      const res = await api.post<{ user: unknown }>("/api/auth/google");
      setSession({ user: res.user as never, shop: null });
      await finish("google");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  async function demoLogin() {
    setBusy("demo");
    try {
      await api.post("/api/auth/login", { email: "owner@shopflow.demo", password: "demo1234" });
      await finish("demo");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  if (redirecting) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Brand panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-canopy p-10 text-canopy-foreground lg:flex">
        <div className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-marigold/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 size-96 rounded-full bg-white/10 blur-3xl" />
        <button onClick={() => navigate("/")} className="relative">
          <Wordmark dark size={38} />
        </button>
        <div className="relative max-w-md">
          <BotMascot size={150} mood="happy" />
          <h2 className="mt-4 font-heading text-3xl font-bold leading-tight">Your shop, open around the clock.</h2>
          <p className="mt-3 text-canopy-foreground/85">
            The agent answers customers, takes orders and checks stock — and hands the chat to you when a human
            genuinely needs to step in.
          </p>
        </div>
        <p className="relative text-sm text-canopy-foreground/70">Market stall meets control room.</p>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center bg-background px-4 py-12">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <BackButton to="/" label="Back to home" />
            <button onClick={() => navigate("/")}>
              <Wordmark size={34} />
            </button>
          </div>
          <h1 className="font-heading text-2xl font-bold">Welcome to ShopFlow</h1>
          <p className="mt-1 text-sm text-muted-foreground">Sign in to run your shop, or create a free account.</p>

          <Tabs defaultValue="login" className="mt-6">
            <TabsList className="grid w-full grid-cols-2 rounded-xl">
              <TabsTrigger value="login">Sign in</TabsTrigger>
              <TabsTrigger value="signup">Create account</TabsTrigger>
            </TabsList>

            <TabsContent value="login">
              <form
                className="space-y-4 pt-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  submit("login", new FormData(e.currentTarget));
                }}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="li-email">Email</Label>
                  <Input id="li-email" name="email" type="email" placeholder="you@business.com" required autoComplete="email" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="li-pass">Password</Label>
                  <Input id="li-pass" name="password" type="password" placeholder="••••••••" required autoComplete="current-password" />
                </div>
                <Button type="submit" className="w-full bg-canopy text-canopy-foreground hover:bg-canopy/90" disabled={busy !== null}>
                  {busy === "login" ? <Loader2 className="size-4 animate-spin" /> : "Sign in"}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="signup">
              <form
                className="space-y-4 pt-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  submit("signup", new FormData(e.currentTarget));
                }}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="su-name">Your name</Label>
                  <Input id="su-name" name="name" placeholder="Amina" autoComplete="name" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="su-email">Email</Label>
                  <Input id="su-email" name="email" type="email" placeholder="you@business.com" required autoComplete="email" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="su-pass">Password</Label>
                  <Input id="su-pass" name="password" type="password" placeholder="At least 6 characters" required minLength={6} autoComplete="new-password" />
                </div>
                <Button type="submit" className="w-full bg-canopy text-canopy-foreground hover:bg-canopy/90" disabled={busy !== null}>
                  {busy === "signup" ? <Loader2 className="size-4 animate-spin" /> : "Create free account"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>

          <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>

          <div className="space-y-2.5">
            <Button variant="outline" className="w-full whitespace-normal bg-card shadow-chunky" onClick={googleDemo} disabled={busy !== null}>
              {busy === "google" ? <Loader2 className="size-4 animate-spin" /> : (
                <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="#EA4335" d="M12 5.04c1.62 0 3.06.56 4.2 1.64l3.12-3.12C17.46 1.8 14.96.72 12 .72 7.44.72 3.56 3.36 1.72 7.16l3.66 2.84C6.26 7.14 8.88 5.04 12 5.04z"/><path fill="#4285F4" d="M23.28 12.26c0-.8-.08-1.56-.2-2.3H12v4.48h6.34c-.28 1.48-1.1 2.74-2.34 3.58l3.62 2.8c2.12-1.96 3.66-4.84 3.66-8.56z"/><path fill="#FBBC05" d="M5.4 14.28a6.9 6.9 0 0 1 0-4.28L1.72 7.16a11.28 11.28 0 0 0 0 9.96l3.66-2.84z"/><path fill="#34A853" d="M12 23.28c3.04 0 5.58-1 7.44-2.72l-3.62-2.8c-1 .68-2.3 1.08-3.82 1.08-3.12 0-5.74-2.1-6.62-4.96l-3.66 2.84C3.56 20.64 7.44 23.28 12 23.28z"/></svg>
              )}
              Continue with Google <span className="text-xs text-muted-foreground">(sandbox demo identity)</span>
            </Button>
            <Button variant="secondary" className="w-full gap-2" onClick={demoLogin} disabled={busy !== null}>
              <Sparkles className="size-4 text-marigold-foreground" />
              Explore the loaded demo account
            </Button>
          </div>

          <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
            <Mail className="size-3.5" /> Demo account: owner@shopflow.demo · demo1234
          </p>
        </div>
      </div>
    </div>
  );
}
