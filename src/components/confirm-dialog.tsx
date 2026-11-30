"use client";

import { Loader2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

/**
 * App-wide confirmation popup for making changes — every meaningful save,
 * toggle or delete goes through this before anything is committed.
 *
 * Controlled usage:
 *   const [confirm, setConfirm] = useState(false);
 *   <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="…" description="…"
 *                  confirmLabel="Save changes" busy={saving} onConfirm={doSave} />
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Yes, continue",
  cancelLabel = "Cancel",
  tone = "default",
  busy = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "default" for saves, "destructive" for deletions/disconnections. */
  tone?: "default" | "destructive";
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="rounded-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-heading">{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{cancelLabel}</AlertDialogCancel>
          <Button
            className={tone === "destructive" ? "bg-destructive text-white hover:bg-destructive/90" : "bg-canopy text-canopy-foreground hover:bg-canopy/90"}
            onClick={() => void onConfirm()}
            disabled={busy}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
