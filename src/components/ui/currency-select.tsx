"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { CURRENCIES, POPULAR_CURRENCY_CODES, currencyByCode } from "@/lib/locale";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Searchable world-currency picker. `value` is an ISO 4217 code ("GHS").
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

  const popular = useMemo(
    () => POPULAR_CURRENCY_CODES.map((code) => CURRENCIES.find((c) => c.code === code)).filter((c): c is NonNullable<typeof c> => Boolean(c)),
    []
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Currency"
          className={cn("h-10 w-full justify-between bg-card font-normal", !selected && "text-muted-foreground", className)}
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
      </PopoverTrigger>
      <PopoverContent className="w-[min(20rem,88vw)] rounded-2xl p-0" align="start">
        <Command>
          <CommandInput placeholder="Search currency…" />
          <CommandList className="max-h-72">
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
      </PopoverContent>
    </Popover>
  );
}
