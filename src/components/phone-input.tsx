"use client";

import {
  AsYouType,
  type CountryCode,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
} from "libphonenumber-js/min";
import { ChevronDown } from "lucide-react";
import * as React from "react";
import { cn } from "~/lib/utils";

const flag = (cc: string) => String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

let countryList: { code: CountryCode; name: string; dial: string }[] | undefined;
function countries() {
  if (countryList) return countryList;
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  countryList = getCountries()
    .map((code) => ({ code, name: names.of(code) ?? code, dial: getCountryCallingCode(code) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return countryList;
}

const isCountry = (c: string | null | undefined): c is CountryCode =>
  !!c && (getCountries() as string[]).includes(c.toUpperCase());

/** Best guess at where the visitor is: the server's hint (Cloudflare geo), else the browser's locale. */
export function guessCountry(hint?: string | null): CountryCode {
  if (isCountry(hint)) return hint.toUpperCase() as CountryCode;
  try {
    const region = new Intl.Locale(navigator.language).maximize().region;
    if (isCountry(region)) return region as CountryCode;
  } catch {}
  return "US";
}

/** True when `value` is a complete, dialable number. */
export const isValidPhone = (value: string) => !!parsePhoneNumberFromString(value)?.isValid();

/**
 * Phone number with a country picker in front. Emits the full international number
 * ("+1 646 555 0142") so the server never has to guess the country.
 */
export function PhoneInput({
  id,
  value,
  onChange,
  defaultCountry,
  invalid,
}: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  defaultCountry?: string | null;
  invalid?: boolean;
}) {
  const [country, setCountry] = React.useState<CountryCode>(
    () => parsePhoneNumberFromString(value)?.country ?? guessCountry(defaultCountry),
  );
  const dial = getCountryCallingCode(country);
  const [national, setNational] = React.useState(() => parsePhoneNumberFromString(value)?.formatNational() ?? "");

  const emit = (cc: CountryCode, text: string) => {
    // Someone pasted a full "+44 …" number: follow it to that country.
    if (text.trim().startsWith("+")) {
      const p = parsePhoneNumberFromString(text);
      if (p?.country) {
        setCountry(p.country);
        setNational(p.formatNational());
        onChange(p.formatInternational());
        return;
      }
    }
    const typed = new AsYouType(cc);
    const shown = text.length < national.length ? text : typed.input(text);
    setNational(shown);
    const digits = text.replace(/\D/g, "");
    onChange(digits ? `+${getCountryCallingCode(cc)} ${shown}` : "");
  };

  return (
    <div
      className={cn(
        "flex h-10 w-full rounded-[10px] border border-neutral-200 bg-white text-sm transition-[border-color,box-shadow] duration-150 focus-within:border-neutral-400 focus-within:ring-4 focus-within:ring-neutral-900/5 dark:border-neutral-800 dark:bg-neutral-900 dark:focus-within:border-neutral-600 dark:focus-within:ring-white/5",
        invalid && "border-red-400 focus-within:ring-red-500/10 dark:border-red-400",
      )}
    >
      <label className="relative flex shrink-0 cursor-pointer items-center gap-1.5 border-neutral-200 border-r pr-2 pl-3 text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
        <span aria-hidden className="text-base leading-none">
          {flag(country)}
        </span>
        <span className="tabular-nums">+{dial}</span>
        <ChevronDown aria-hidden className="size-3.5 text-neutral-400" />
        <select
          aria-label="Country code"
          value={country}
          onChange={(e) => {
            const cc = e.target.value as CountryCode;
            setCountry(cc);
            emit(cc, national);
          }}
          className="absolute inset-0 cursor-pointer appearance-none opacity-0"
        >
          {countries().map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} (+{c.dial})
            </option>
          ))}
        </select>
      </label>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        value={national}
        onChange={(e) => emit(country, e.target.value)}
        aria-invalid={invalid}
        placeholder={country === "US" || country === "CA" ? "(555) 123-4567" : "Phone number"}
        className="min-w-0 flex-1 bg-transparent px-3 text-neutral-900 outline-none placeholder:text-neutral-400 dark:text-neutral-100 dark:placeholder:text-neutral-500"
      />
    </div>
  );
}
