"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/components/session";
import { api, ApiError } from "@/lib/client";
import { navigate } from "@/lib/router";
import { toast } from "sonner";
import { ArrowLeft, Loader2, ShieldCheck } from "lucide-react";

/**
 * Dedicated sign-in for ShopFlow platform administrators. Completely separate
 * from the shop-owner page at /auth — different route, different API endpoint,
 * and the server refuses non-admin accounts here (and admins on /auth).
 */
export function AdminLoginView() {
  const { setSession, user, loading } = useSession();
  const [busy, setBusy] = useState(false);

  // Already signed in as an admin? Straight to the console.
  useEffect(() => {
    if (!loading && user?.role === "admin") navigate("/admin");
  }, [loading, user]);

  async function submit(form: FormData) {
    setBusy(true);
    try {
      const res = await api.post<{ user: { id: string; role: string } }>(
        "/api/auth/admin/login",
        Object.fromEntries(form.entries()),
      );
      setSession({ user: res.user as never, shop: null });
      navigate("/admin");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-canopy px-4 py-12 text-canopy-foreground">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -right-24 -top-24 size-96 rounded-full bg-marigold/20 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 size-96 rounded-full bg-white/10 blur-3xl" />
      </div>

      <div className="relative w-full max-w-md">
        <button
          onClick={() => navigate("/")}
          className="mb-8 inline-flex items-center gap-2 text-sm text-canopy-foreground/70 transition-colors hover:text-canopy-foreground"
        >
          <ArrowLeft className="size-4" /> Back to ShopFlow
        </button>

        <div className="rounded-2xl border border-white/10 bg-card p-8 text-card-foreground shadow-chunky">
          <div className="flex size-12 items-center justify-center rounded-xl bg-canopy text-canopy-foreground">
            <ShieldCheck className="size-6" />
          </div>
          <h1 className="mt-5 font-heading text-2xl font-bold">ShopFlow Admin</h1>
          <p className="mt-1 text-sm text-muted-foreground">Platform administration portal. Authorized staff only.</p>

          <form
            className="mt-6 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              submit(new FormData(e.currentTarget));
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="ad-email">Admin email</Label>
              <Input id="ad-email" name="email" type="email" placeholder="Platform admin email" required autoComplete="email" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ad-pass">Password</Label>
              <Input id="ad-pass" name="password" type="password" placeholder="••••••••" required autoComplete="current-password" />
            </div>
            <Button type="submit" className="w-full bg-canopy text-canopy-foreground hover:bg-canopy/90" disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : "Sign in to admin portal"}
            </Button>
          </form>

          <p className="mt-5 text-center text-xs text-muted-foreground">
            Shop owners and staff sign in from the main site — this page is for platform admins only.
          </p>
        </div>
      </div>
    </div>
  );
}
