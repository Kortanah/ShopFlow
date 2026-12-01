"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { usePanelScrollFix } from "@/hooks/use-panel-scroll-fix";
import { COUNTRIES, POPULAR_COUNTRY_CODES, countryByIso, flagEmoji } from "@/lib/locale";
import { Check, ChevronsUpDown, Globe } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Searchable world-country picker rendered as an inline expanding panel.
 *
 * Deliberately NOT a Popover: inside the checkout Sheet, Radix's modal scroll
 * lock swallowed wheel/touch events aimed at body-level popovers, leaving long
 * lists unscrollable. An inline panel lives inside the sheet's own tree and
 * scrolls natively everywhere, including touch.
 *
 * Lists show flag + country name only — the dial code belongs on the phone
 * field's compact chip, not next to a country name.
 * `value` is an ISO 3166-1 alpha-2 code ("GH"); "" / null = nothing chosen.
 */
export function CountrySelect({
  value,
  onChange,
  compact = false,
  placeholder = "Select country",
  className,
  id,
}: {
  value: string | null | undefined;
  onChange: (iso2: string) => void;
  /** Compact trigger (flag + dial code only) for use inside a phone input. */
  compact?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = countryByIso(value ?? undefined);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [listMaxH, setListMaxH] = useState<number | null>(null);
  // Radix scroll-lock workaround: drive list scrolling ourselves (see hook).
  usePanelScrollFix(open, panelRef, listRef);

  // Keep the panel inside its overlay (sheet/dialog): cap the list at the space that is actually visible.
  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const top = panel.getBoundingClientRect().top;
      const overlay = panel.closest('[role="dialog"]');
      const bottom = overlay ? overlay.getBoundingClientRect().bottom : window.innerHeight;
      const avail = bottom - top - 12 - 46; // panel padding + search input
      setListMaxH(Math.max(120, Math.min(compact ? 224 : 288, avail)));
    });
    return () => cancelAnimationFrame(raf);
  }, [open, compact]);

  const popular = useMemo(
    () => POPULAR_COUNTRY_CODES.map((iso) => COUNTRIES.find((c) => c.iso2 === iso)).filter((c): c is NonNullable<typeof c> => Boolean(c)),
    []
  );

  return (
    <span className={cn(compact ? "relative inline-block shrink-0" : "relative block w-full", !compact && className)}>
      <Button
        ref={btnRef}
        id={id}
        type="button"
        variant="outline"
        role="combobox"
        aria-expanded={open}
        aria-label="Country"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "bg-card font-normal",
          compact ? cn("h-10 gap-1.5 px-3", className) : "h-10 w-full justify-between",
          !selected && !compact && "text-muted-foreground"
        )}
      >
        {selected ? (
          compact ? (
            <span className="flex items-center gap-1.5 text-sm">
              <span aria-hidden>{flagEmoji(selected.iso2)}</span>
              <span className="font-semibold">+{selected.dial}</span>
            </span>
          ) : (
            <span className="flex min-w-0 items-center gap-2 text-sm">
              <span aria-hidden>{flagEmoji(selected.iso2)}</span>
              <span className="truncate font-medium">{selected.name}</span>
            </span>
          )
        ) : compact ? (
          <Globe className="size-4 text-muted-foreground" />
        ) : (
          <span className="text-sm">{placeholder}</span>
        )}
        {!compact && <ChevronsUpDown className="size-4 shrink-0 opacity-50" />}
      </Button>

      {open && (
        <>
          {/* Invisible click-catcher: taps elsewhere close the panel (no portal, so no dismiss machinery) */}
          <div className="fixed inset-0 z-20" aria-hidden onClick={() => setOpen(false)} />
          <div
            ref={panelRef}
            className={cn(
              "absolute left-0 top-full z-30 mt-1 overflow-hidden rounded-2xl border bg-popover shadow-lg",
              compact ? "w-80 max-w-[min(20rem,calc(100vw-3.5rem))]" : "w-full"
            )}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
            }}
          >
            <Command>
              <CommandInput placeholder="Search country or code…" />
              <CommandList ref={listRef} style={listMaxH ? { maxHeight: listMaxH } : undefined} className={compact ? "max-h-56" : "max-h-72"}>
                <CommandEmpty>No country found.</CommandEmpty>
                <CommandGroup heading="Popular">
                  {popular.map((c) => (
                    <CommandItem
                      key={c.iso2}
                      value={`${c.name} ${c.iso2} +${c.dial}`}
                      onSelect={() => {
                        onChange(c.iso2);
                        setOpen(false);
                      }}
                    >
                      <span aria-hidden>{flagEmoji(c.iso2)}</span>
                      <span className="flex-1 truncate">{c.name}</span>
                      <Check className={cn("size-4", selected?.iso2 === c.iso2 ? "opacity-100" : "opacity-0")} />
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandGroup heading="All countries">
                  {COUNTRIES.map((c) => (
                    <CommandItem
                      key={c.iso2}
                      value={`${c.name} ${c.iso2} +${c.dial}`}
                      onSelect={() => {
                        onChange(c.iso2);
                        setOpen(false);
                      }}
                    >
                      <span aria-hidden>{flagEmoji(c.iso2)}</span>
                      <span className="flex-1 truncate">{c.name}</span>
                      <Check className={cn("size-4", selected?.iso2 === c.iso2 ? "opacity-100" : "opacity-0")} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </div>
        </>
      )}
    </span>
  );
}
