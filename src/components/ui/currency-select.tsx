"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { usePanelScrollFix } from "@/hooks/use-panel-scroll-fix";
import { CURRENCIES, POPULAR_CURRENCY_CODES, currencyByCode } from "@/lib/locale";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Searchable world-currency picker rendered as an inline expanding panel —
 * same reasoning as CountrySelect: a Popover's body-level content can't be
 * scrolled while a modal Sheet/Dialog holds Radix's scroll lock, so we render
 * inside the page/sheet tree instead. `value` is an ISO 4217 code ("GHS").
 * Every entry carries its real symbol ("GH₵", "₦", "KSh"…) and decimal digits,
 * which the shared money() formatter uses everywhere prices are shown.
 */
export function CurrencySelect({
  value,
  onChange,
  placeholder = "Select currency",
  className,
  id,
}: {
  value: string | null | undefined;
  onChange: (code: string) => void;
  placeholder?: string;
  className?: string;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = currencyByCode(value ?? "USD");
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
      setListMaxH(Math.max(120, Math.min(288, avail)));
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

  const popular = useMemo(
    () => POPULAR_CURRENCY_CODES.map((code) => CURRENCIES.find((c) => c.code === code)).filter((c): c is NonNullable<typeof c> => Boolean(c)),
    []
  );

  return (
    <span className={cn("relative block w-full", className)}>
      <Button
        id={id}
        type="button"
        variant="outline"
        role="combobox"
        aria-expanded={open}
        aria-label="Currency"
        onClick={() => setOpen((o) => !o)}
        className={cn("h-10 w-full justify-between bg-card font-normal", !selected && "text-muted-foreground")}
      >
        {selected ? (
          <span className="flex min-w-0 items-center gap-2 text-sm">
            <span className="w-10 shrink-0 text-right font-mono text-xs font-bold text-muted-foreground">{selected.symbol}</span>
            <span className="truncate font-medium">{selected.code}</span>
            <span className="hidden truncate text-xs text-muted-foreground sm:inline">{selected.name}</span>
          </span>
        ) : (
          <span className="text-sm">{placeholder}</span>
        )}
        <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
      </Button>

      {open && (
        <>
          {/* Invisible click-catcher: taps elsewhere close the panel */}
          <div className="fixed inset-0 z-20" aria-hidden onClick={() => setOpen(false)} />
          <div
            ref={panelRef}
            className="absolute left-0 top-full z-30 mt-1 w-full overflow-hidden rounded-2xl border bg-popover shadow-lg"
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
            }}
          >
            <Command>
              <CommandInput placeholder="Search currency…" />
              <CommandList ref={listRef} style={listMaxH ? { maxHeight: listMaxH } : undefined} className="max-h-72">
                <CommandEmpty>No currency found.</CommandEmpty>
                <CommandGroup heading="Popular">
                  {popular.map((c) => (
                    <CommandItem
                      key={c.code}
                      value={`${c.code} ${c.name} ${c.symbol}`}
                      onSelect={() => {
                        onChange(c.code);
                        setOpen(false);
                      }}
                    >
                      <span className="w-10 shrink-0 text-right font-mono text-xs font-bold text-muted-foreground">{c.symbol}</span>
                      <span className="font-semibold">{c.code}</span>
                      <span className="flex-1 truncate text-muted-foreground">{c.name}</span>
                      <Check className={cn("size-4", selected?.code === c.code ? "opacity-100" : "opacity-0")} />
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandGroup heading="All currencies">
                  {CURRENCIES.map((c) => (
                    <CommandItem
                      key={c.code}
                      value={`${c.code} ${c.name} ${c.symbol}`}
                      onSelect={() => {
                        onChange(c.code);
                        setOpen(false);
                      }}
                    >
                      <span className="w-10 shrink-0 text-right font-mono text-xs font-bold text-muted-foreground">{c.symbol}</span>
                      <span className="font-semibold">{c.code}</span>
                      <span className="flex-1 truncate text-muted-foreground">{c.name}</span>
                      <Check className={cn("size-4", selected?.code === c.code ? "opacity-100" : "opacity-0")} />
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
