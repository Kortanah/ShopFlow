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
import { Loader2 } from "lucide-react";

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
    toast.success("Signed in 👋");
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

        </div>
      </div>
    </div>
  );
}
