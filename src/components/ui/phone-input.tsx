"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { CountrySelect } from "@/components/ui/country-select";
import { countryByIso, countryFromPhone, isKnownCountry } from "@/lib/locale";
import { cn } from "@/lib/utils";

const digitsOf = (v: string) => v.replace(/[^0-9]/g, "");

/**
 * Country-aware phone input: a compact dial-code country picker glued to the
 * national number field. The value is always the full international number
 * ("+233241234567") — exactly what WhatsApp / wa.me and the Telegram-style
 * backends expect — or "" when the field is empty.
 *
 * The country is derived from the stored number; `defaultCountry` (the shop's
 * business country) is the fallback while the field is empty. Pasting a full
 * international number re-detects the country automatically.
 */
export function PhoneInput({
  value,
  onChange,
  defaultCountry,
  id,
  placeholder = "24 123 4567",
  className,
  inputClassName,
}: {
  value: string;
  onChange: (international: string) => void;
  defaultCountry?: string | null;
  id?: string;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
}) {
  const [pickedIso, setPickedIso] = useState<string | null>(null);

  const fromValue = useMemo(() => countryFromPhone(value ?? ""), [value]);
  const fallbackIso = defaultCountry && isKnownCountry(defaultCountry) ? defaultCountry.toUpperCase() : "US";
  const iso = pickedIso ?? fromValue?.iso2 ?? fallbackIso;
  const country = countryByIso(iso)!;

  // national part shown in the text field (digits after the dial code)
  const national = fromValue && fromValue.iso2 === iso ? digitsOf(value ?? "").slice(country.dial.length) : digitsOf(value ?? "");

  function emit(dial: string, nationalDigits: string) {
    onChange(nationalDigits ? `+${dial}${nationalDigits}` : "");
  }

  function handleCountryChange(nextIso: string) {
    setPickedIso(nextIso);
    const next = countryByIso(nextIso)!;
    // keep the digits typed so far, but drop the old prefix on paste-style values
    const rest = fromValue && fromValue.iso2 !== nextIso ? digitsOf(value ?? "").slice(fromValue.dial.length) : national;
    emit(next.dial, rest);
  }

  function handleInput(raw: string) {
    // pasted international number ("+44 7911 123456") → re-detect the country
    if (raw.trim().startsWith("+")) {
      const detected = countryFromPhone(raw);
      if (detected) {
        setPickedIso(detected.iso2);
        emit(detected.dial, digitsOf(raw).slice(detected.dial.length));
        return;
      }
    }
    emit(country.dial, digitsOf(raw).slice(0, 15));
  }

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <CountrySelect value={iso} onChange={handleCountryChange} compact className="shrink-0" />
      <Input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        value={national}
        onChange={(e) => handleInput(e.target.value)}
        placeholder={placeholder}
        className={inputClassName}
      />
    </div>
  );
}
