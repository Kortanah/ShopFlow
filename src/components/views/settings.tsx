"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/components/session";
import { api, ApiError } from "@/lib/client";
import { navigate } from "@/lib/router";
import { toast } from "sonner";
import { CreditCard, LogOut, ShieldCheck, Trash2, UserRound, Users } from "lucide-react";
import { BotMascot } from "@/components/brand";
import { ConfirmDialog } from "@/components/confirm-dialog";

type Member = { id: string; role: string; user: { name: string | null; email: string } };

export function SettingsView() {
  const { user, shop, setSession } = useSession();
  const [members, setMembers] = useState<Member[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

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

  /** Delete account = move everything to the platform trash (an admin can restore it). */
  async function deleteAccount() {
    setDeleting(true);
    try {
      await api.del("/api/auth/account");
      setSession({ user: null, shop: null });
      navigate("/");
      toast.success("Account deleted — it is in the trash if you change your mind");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not delete the account");
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold">Settings</h2>
        <p className="text-sm text-muted-foreground">Account, team and plan. Payments and withdrawals live in their own sections in the menu.</p>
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
            <span className="grid size-9 place-items-center rounded-xl bg-marigold/20 text-marigold-foreground dark:text-marigold"><CreditCard className="size-4" /></span>
            Plan
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-heading text-lg font-bold">Free plan</p>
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
            Per-shop data isolation is enforced server-side for every query.
          </p>
          <Button variant="outline" className="gap-2 bg-card" onClick={signOut}>
            <LogOut className="size-4" /> Sign out
          </Button>
        </CardContent>
      </Card>

      <Card className="rounded-3xl border-2 border-destructive/30 shadow-chunky">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2.5 font-heading text-base">
            <span className="grid size-9 place-items-center rounded-xl bg-destructive/10 text-destructive"><Trash2 className="size-4" /></span>
            Danger zone
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-background px-4 py-3">
            <div>
              <p className="text-sm font-bold">Delete account</p>
              <p className="text-xs text-muted-foreground">
                Your account and shop move to the platform trash — not destroyed. A platform admin can see and restore them; nothing is ever deleted outright.
              </p>
            </div>
            <Button variant="outline" className="shrink-0 gap-2 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="size-4" /> Delete account
            </Button>
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete your account?"
        description={`"${user?.email}" and ${shop?.name ?? "your shop"} will be moved to the platform trash and you will be signed out. An admin can restore them — you can also come back by signing up again with the same email.`}
        confirmLabel={deleting ? "Deleting…" : "Delete account"}
        tone="destructive"
        busy={deleting}
        onConfirm={deleteAccount}
      />

      <div className="flex justify-center pb-4">
        <BotMascot size={90} mood="happy" />
      </div>
    </div>
  );
}
