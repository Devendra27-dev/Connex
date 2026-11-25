"use client";
import * as React from "react";
import { Input, Select } from "./form";
import { formatMoney, parseMoneyInput, type Currency } from "@/lib/money";
import { normalisePhone } from "@/lib/phone";
import type { CountryCode } from "libphonenumber-js";

/**
 * Money input: accepts 75L / 1.2 Cr / 7500000 and reports integer minor units.
 * Shows the parsed value ("= ₹75 L") or an inline error on blur.
 */
export function MoneyInput({
  id,
  value,
  onChange,
  currency = "INR",
  placeholder,
  required,
  onErrorChange,
  ariaLabel,
}: {
  id?: string;
  value: number | null;
  onChange: (minor: number | null) => void;
  currency?: Currency | string;
  placeholder?: string;
  required?: boolean;
  onErrorChange?: (err: string | null) => void;
  ariaLabel?: string;
}) {
  const [text, setText] = React.useState(() => (value ? formatMoney(value, currency).replace(/[₹$£]/, "") : ""));
  const [error, setError] = React.useState<string | null>(null);
  const [touched, setTouched] = React.useState(false);
  const lastExternal = React.useRef(value);

  React.useEffect(() => {
    if (value !== lastExternal.current) {
      lastExternal.current = value;
      const parsed = parseMoneyInput(text, currency);
      if (!(parsed.ok && parsed.minor === value)) setText(value ? formatMoney(value, currency).replace(/[₹$£]/, "") : "");
    }
  }, [value, currency, text]);

  function apply(t: string, final: boolean) {
    setText(t);
    if (!t.trim()) {
      const err = required && final ? "Enter an amount" : null;
      setError(err);
      onErrorChange?.(err);
      lastExternal.current = null;
      onChange(null);
      return;
    }
    const r = parseMoneyInput(t, currency);
    if (r.ok) {
      setError(null);
      onErrorChange?.(null);
      lastExternal.current = r.minor;
      onChange(r.minor);
    } else {
      if (final) setError(r.error);
      onErrorChange?.(r.error);
      lastExternal.current = null;
      onChange(null);
    }
  }

  const parsed = text.trim() ? parseMoneyInput(text, currency) : null;
  const sym = currency === "USD" ? "$" : currency === "GBP" ? "£" : "₹";
  return (
    <div>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" aria-hidden>
          {sym}
        </span>
        <Input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          className="pl-7"
          value={text}
          aria-label={ariaLabel}
          aria-invalid={!!error && touched}
          aria-describedby={error && id ? `${id}-money-error` : undefined}
          placeholder={placeholder ?? (currency === "INR" ? "e.g. 75L or 1.2 Cr" : "e.g. 450k")}
          onChange={(e) => apply(e.target.value, false)}
          onBlur={() => {
            setTouched(true);
            apply(text, true);
          }}
        />
      </div>
      {error && touched ? (
        <p id={id ? `${id}-money-error` : undefined} role="alert" className="mt-1 text-xs font-medium text-red">
          {error}
        </p>
      ) : parsed?.ok ? (
        <p className="tabular mt-1 text-xs text-mute">= {formatMoney(parsed.minor, currency)}</p>
      ) : null}
    </div>
  );
}

const COUNTRIES: Array<{ code: CountryCode; label: string; dial: string }> = [
  { code: "IN", label: "India", dial: "+91" },
  { code: "AE", label: "UAE", dial: "+971" },
  { code: "GB", label: "UK", dial: "+44" },
  { code: "US", label: "USA", dial: "+1" },
  { code: "SG", label: "Singapore", dial: "+65" },
  { code: "AU", label: "Australia", dial: "+61" },
  { code: "CA", label: "Canada", dial: "+1" },
];

/** Country selector + number. Normalises to E.164 on blur; reports error text. */
export function PhoneInput({
  id,
  value,
  onChange,
  onBlurNormalised,
  defaultCountry = "IN",
  error,
  required,
  ariaLabel,
}: {
  id?: string;
  value: string;
  onChange: (raw: string, e164: string | null, err: string | null) => void;
  onBlurNormalised?: (e164: string | null) => void;
  defaultCountry?: CountryCode;
  error?: string | null;
  required?: boolean;
  ariaLabel?: string;
}) {
  const [country, setCountry] = React.useState<CountryCode>(defaultCountry);
  function evaluate(raw: string, c: CountryCode) {
    if (!raw.trim()) return { e164: null, err: required ? "Enter a phone number" : null };
    const r = normalisePhone(raw, c);
    return r.ok ? { e164: r.e164, err: null } : { e164: null, err: r.error };
  }
  return (
    <div className="flex gap-2">
      <Select
        aria-label="Country code"
        className="w-[104px] shrink-0"
        value={country}
        onChange={(e) => {
          const c = e.target.value as CountryCode;
          setCountry(c);
          const { e164, err } = evaluate(value, c);
          onChange(value, e164, err);
        }}
      >
        {COUNTRIES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.code} {c.dial}
          </option>
        ))}
      </Select>
      <Input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        aria-label={ariaLabel}
        placeholder={country === "IN" ? "98765 43210" : "Phone number"}
        value={value}
        aria-invalid={!!error}
        aria-describedby={error && id ? `${id}-error` : undefined}
        onChange={(e) => {
          const { e164, err } = evaluate(e.target.value, country);
          onChange(e.target.value, e164, err);
        }}
        onBlur={() => {
          const { e164 } = evaluate(value, country);
          onBlurNormalised?.(e164);
        }}
      />
    </div>
  );
}
