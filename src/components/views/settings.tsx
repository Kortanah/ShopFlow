"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/components/session";
import { api } from "@/lib/client";
import { navigate } from "@/lib/router";
import { toast } from "sonner";
import { CreditCard, LogOut, ShieldCheck, UserRound, Users } from "lucide-react";
import { BotMascot } from "@/components/brand";

type Member = { id: string; role: string; user: { name: string | null; email: string } };

export function SettingsView() {
  const { user, shop } = useSession();
  const [members, setMembers] = useState<Member[]>([]);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get<{ shop: { members: Member[] } | null }>("/api/shop");
        setMembers(res.shop?.members ?? []);
      } catch {
        /* ignore */
      }
    })();
  }, []);

  async function signOut() {
    await api.post("/api/auth/logout");
    navigate("/");
    toast.success("Signed out — see you soon!");
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold">Settings</h2>
        <p className="text-sm text-muted-foreground">Account, team and plan.</p>
      </div>

      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2.5 font-heading text-base">
            <span className="grid size-9 place-items-center rounded-xl bg-canopy text-canopy-foreground"><UserRound className="size-4" /></span>
            Account
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-background px-4 py-3">
            <div>
              <p className="text-sm font-bold">{user?.name}</p>
              <p className="text-xs text-muted-foreground">{user?.email}</p>
            </div>
            <Badge variant="outline" className="rounded-full">{user?.provider === "google-demo" ? "Google (demo)" : "Email"}</Badge>
          </div>
          <div className="flex items-center justify-between rounded-xl border bg-background px-4 py-3">
            <div>
              <p className="text-sm font-bold">{shop?.name}</p>
              <p className="text-xs text-muted-foreground">/s/{shop?.slug}</p>
            </div>
            <Badge variant="outline" className="rounded-full">Owner</Badge>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2.5 font-heading text-base">
            <span className="grid size-9 place-items-center rounded-xl bg-secondary text-secondary-foreground"><Users className="size-4" /></span>
            Team
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {members.map((m) => (
            <div key={m.id} className="flex items-center justify-between rounded-xl border bg-background px-4 py-3">
              <div>
                <p className="text-sm font-bold">{m.user.name ?? m.user.email}</p>
                <p className="text-xs text-muted-foreground">{m.user.email}</p>
              </div>
              <Badge variant="outline" className="rounded-full capitalize">{m.role}</Badge>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Staff accounts and shared inboxes arrive with the team plan.</p>
        </CardContent>
      </Card>

      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2.5 font-heading text-base">
            <span className="grid size-9 place-items-center rounded-xl bg-marigold/20 text-marigold-foreground"><CreditCard className="size-4" /></span>
            Plan
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-heading text-lg font-bold">Free sandbox</p>
            <p className="text-xs text-muted-foreground">Everything unlocked while we build together — pricing comes later.</p>
          </div>
          <Button variant="outline" className="bg-card" disabled>
            Upgrade (coming soon)
          </Button>
        </CardContent>
      </Card>

      <Card className="rounded-3xl border-2 shadow-chunky">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <ShieldCheck className="size-4 text-canopy" />
            Sandbox demo — per-shop RLS is enforced server-side for every query.
          </p>
          <Button variant="outline" className="gap-2 bg-card" onClick={signOut}>
            <LogOut className="size-4" /> Sign out
          </Button>
        </CardContent>
      </Card>

      <div className="flex justify-center pb-4">
        <BotMascot size={90} mood="happy" />
      </div>
    </div>
  );
}
