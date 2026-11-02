"use client";

import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { navigate } from "@/lib/router";
import { cn } from "@/lib/utils";

/**
 * Round back-arrow button used in page headers.
 * - `to`        → always navigate to this route
 * - no `to`     → browser history back, falling back to `fallback` when there is no history
 */
export function BackButton({
  to,
  fallback = "/",
  label = "Go back",
  className,
}: {
  to?: string;
  fallback?: string;
  label?: string;
  className?: string;
}) {
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={label}
      title={label}
      className={cn("shrink-0 rounded-full bg-card shadow-chunky", className)}
      onClick={() => {
        if (to) navigate(to);
        else if (window.history.length > 1) window.history.back();
        else navigate(fallback);
      }}
    >
      <ArrowLeft className="size-4.5" />
    </Button>
  );
}
