"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { categoryOptions } from "@/lib/categories";
import { cn } from "@/lib/utils";

/**
 * Product category picker — always a fixed list, never free typing.
 * A value saved before this list existed still shows up (appended at the end)
 * so existing products can be re-saved without losing their category.
 */
export function CategorySelect({
  value,
  onChange,
  placeholder = "Select category",
  className,
  id,
}: {
  value: string | null | undefined;
  onChange: (category: string) => void;
  placeholder?: string;
  className?: string;
  id?: string;
}) {
  return (
    <Select value={value || undefined} onValueChange={onChange}>
      <SelectTrigger id={id} aria-label="Category" className={cn("w-full bg-card", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {categoryOptions(value).map((c) => (
          <SelectItem key={c} value={c}>
            {c}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
