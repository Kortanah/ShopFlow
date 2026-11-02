"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { COUNTRIES, POPULAR_COUNTRY_CODES, countryByIso, flagEmoji } from "@/lib/locale";
import { Check, ChevronsUpDown, Globe } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Searchable world-country picker: flag + name + phone dial code.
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

  const popular = useMemo(
    () => POPULAR_COUNTRY_CODES.map((iso) => COUNTRIES.find((c) => c.iso2 === iso)).filter((c): c is NonNullable<typeof c> => Boolean(c)),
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
          aria-label="Country"
          className={cn(
            "bg-card font-normal",
            compact ? "h-10 shrink-0 gap-1.5 px-3" : "h-10 w-full justify-between",
            !selected && !compact && "text-muted-foreground",
            className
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
                <span className="shrink-0 font-mono text-xs text-muted-foreground">+{selected.dial}</span>
              </span>
            )
          ) : compact ? (
            <Globe className="size-4 text-muted-foreground" />
          ) : (
            <span className="text-sm">{placeholder}</span>
          )}
          {!compact && <ChevronsUpDown className="size-4 shrink-0 opacity-50" />}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(20rem,88vw)] rounded-2xl p-0" align="start">
        <Command>
          <CommandInput placeholder="Search country or code…" />
          <CommandList className="max-h-72">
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
                  <span className="font-mono text-xs text-muted-foreground">+{c.dial}</span>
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
                  <span className="font-mono text-xs text-muted-foreground">+{c.dial}</span>
                  <Check className={cn("size-4", selected?.iso2 === c.iso2 ? "opacity-100" : "opacity-0")} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
