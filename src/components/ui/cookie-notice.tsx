"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Cookie } from "lucide-react";
import { navigate } from "@/lib/router";

/**
 * Cookies & cache notice.
 *
 * ShopFlow genuinely relies on browser storage in a few places, and visitors are
 * told about it once:
 *  - `sf_session` (httpOnly, server-set) keeps the shop owner signed in — essential.
 *  - localStorage caches the mini-shop cart, dismissed notices and PWA state —
 *    so a customer who reopens the shop finds their cart exactly as they left it.
 *  - the service worker cache serves the shell + products offline / on flaky networks.
 *
 * Dismissing writes a real preference cookie (`sf_notice_ack`, 180 days) and a
 * localStorage mirror, so the banner stays hidden even if cookies are blocked.
 */

const ACK_COOKIE = "sf_notice_ack";
const ACK_LS = "sf-notice-ack";

function acknowledged(): boolean {
  try {
    if (document.cookie.includes(`${ACK_COOKIE}=1`)) return true;
    if (window.localStorage.getItem(ACK_LS) === "1") return true;
  } catch {
    /* private browsing — show the notice again, harmless */
  }
  return false;
}

export function CookieNotice() {
  const [mounted, setMounted] = useState(false);
  const [raised, setRaised] = useState(false);

  useEffect(() => {
    // Deferred (not synchronous) so we read browser storage after paint and the
    // banner slides in nicely — SSR never touches document/localStorage.
    const a = setTimeout(() => setMounted(!acknowledged()), 60);
    const b = setTimeout(() => setRaised(true), 160);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);

  if (!mounted) return null;

  function ack() {
    try {
      document.cookie = `${ACK_COOKIE}=1; path=/; max-age=15552000; SameSite=Lax`;
      window.localStorage.setItem(ACK_LS, "1");
    } catch {
      /* private browsing — nothing to persist, still dismiss for this visit */
    }
    setMounted(false);
  }

  return (
    <div
      role="region"
      aria-label="Cookies and cache notice"
      className={`fixed inset-x-3 bottom-3 z-40 transition-all duration-300 sm:left-auto sm:right-4 sm:max-w-md ${
        raised ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
      }`}
    >
      <div className="rounded-3xl border-2 bg-card p-4 shadow-chunky">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-marigold/20 text-marigold-foreground dark:text-marigold">
            <Cookie className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-heading text-sm font-bold">Cookies &amp; cache keep things smooth</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              ShopFlow stores an essential cookie to keep you signed in, remembers your cart and preferences on this
              device, and caches pages so your shop loads fast — even offline.
            </p>
            <div className="mt-3 flex gap-2">
              <Button size="sm" className="bg-canopy text-canopy-foreground hover:bg-canopy/90" onClick={ack}>
                Got it
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { ack(); navigate("/docs"); }}>
                Learn more
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
