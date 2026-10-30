"use client";

// Form fields with error states, shared by setup, contacts and the plan.
// Errors show when the user leaves a field they filled in wrongly, or when they
// press the main button. Empty required fields only complain on the button press.

import { useId, useRef, useState, type ReactNode } from "react";
import { COUNTRIES, flag, joinPhone, parsePhone } from "./validation";

export function useValidation<K extends string>(errors: Record<K, string | null>, empty: Partial<Record<K, boolean>>) {
  const [attempted, setAttempted] = useState(false);
  const [touched, setTouched] = useState<Set<K>>(() => new Set());
  const show = (key: K) => Boolean(errors[key]) && (attempted || (touched.has(key) && !empty[key]));
  const blur = (key: K) => () => setTouched((t) => (t.has(key) ? t : new Set(t).add(key)));
  // Call from the main button. Runs onValid, or shows every error and jumps to the first one.
  const submit = (container: HTMLElement | null, onValid: () => void) => {
    setAttempted(true);
    if (!Object.values(errors).some(Boolean)) {
      onValid();
      return;
    }
    window.requestAnimationFrame(() => {
      const first = container?.querySelector<HTMLElement>('[aria-invalid="true"]');
      first?.scrollIntoView({ block: "center", behavior: "smooth" });
      first?.focus({ preventScroll: true });
    });
  };
  return { show, blur, submit, attempted, setAttempted };
}

function FieldShell({
  id,
  label,
  error,
  hint,
  children,
  className = "",
}: {
  id: string;
  label: ReactNode;
  error?: string | null;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`field ${error ? "invalid" : ""} ${className}`}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {children}
      {error ? (
        <small className="field-message" id={`${id}-msg`} role="alert">
          {error}
        </small>
      ) : hint ? (
        <small className="field-hint" id={`${id}-msg`}>
          {hint}
        </small>
      ) : null}
    </div>
  );
}

export function TextField({
  label,
  value,
  onChange,
  error,
  hint,
  onBlur,
  multiline = false,
  rows = 2,
  digitsOnly = false,
  maxLength,
  ...rest
}: {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  hint?: ReactNode;
  onBlur?: () => void;
  multiline?: boolean;
  rows?: number;
  digitsOnly?: boolean;
  maxLength?: number;
  placeholder?: string;
  type?: string;
  autoComplete?: string;
  autoFocus?: boolean;
  inputMode?: "text" | "numeric" | "tel" | "email";
}) {
  const id = useId();
  const common = {
    id,
    value,
    onBlur,
    maxLength,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error || hint ? `${id}-msg` : undefined,
    onChange: (e: { target: { value: string } }) => onChange(digitsOnly ? e.target.value.replace(/\D/g, "") : e.target.value),
  };
  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      {multiline ? (
        <textarea rows={rows} placeholder={rest.placeholder} autoFocus={rest.autoFocus} {...common} />
      ) : (
        <input {...rest} inputMode={digitsOnly ? "numeric" : rest.inputMode} {...common} />
      )}
    </FieldShell>
  );
}

export function SelectField({ label, value, onChange, options }: { label: ReactNode; value: string; onChange: (value: string) => void; options: string[] }) {
  const id = useId();
  return (
    <FieldShell id={id} label={label}>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </FieldShell>
  );
}

// Country picker (flag and dial code) plus a digits-only number.
// The value is always "+<dial><digits>", e.g. "+4917612345678".
export function PhoneField({
  label,
  value,
  onChange,
  error,
  onBlur,
  hint,
  autoFocus,
  placeholder,
}: {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  onBlur?: () => void;
  hint?: ReactNode;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const id = useId();
  const { country, digits } = parsePhone(value);
  const [droppedZero, setDroppedZero] = useState(false);

  function handleDigits(raw: string) {
    const trimmed = raw.trim();
    // A pasted full number like "+49 176…" or "0049 176…": pick the country from it.
    if (/^(\+|00)/.test(trimmed)) {
      const parsed = parsePhone(trimmed.replace(/^00/, "+"));
      onChange(joinPhone(parsed.country, parsed.digits.replace(/^0+/, "").slice(0, 14)));
      return;
    }
    let next = trimmed.replace(/\D/g, "");
    // The trunk 0 ("0176…", "030…") isn't dialled after the country code. Italy keeps it.
    if (country.iso !== "IT" && next.startsWith("0")) {
      next = next.replace(/^0+/, "");
      setDroppedZero(true);
    }
    onChange(joinPhone(country, next.slice(0, 14)));
  }

  const shownHint = droppedZero && !error ? `No need for the 0 at the start after +${country.dial}.` : hint;

  return (
    <FieldShell id={id} label={label} error={error} hint={shownHint}>
      <div className="phone-row">
        <span className="country-select">
          <span aria-hidden="true">
            {flag(country.iso)} +{country.dial}
          </span>
          <span className="select-chevron" aria-hidden="true" />
          <select
            aria-label="Country code"
            value={country.iso}
            onChange={(e) => {
              const next = COUNTRIES.find((c) => c.iso === e.target.value) ?? country;
              onChange(joinPhone(next, digits));
            }}
          >
            {COUNTRIES.map((c) => (
              <option value={c.iso} key={c.iso}>
                {flag(c.iso)} {c.name} +{c.dial}
              </option>
            ))}
          </select>
        </span>
        <input
          id={id}
          value={digits}
          onChange={(e) => handleDigits(e.target.value)}
          onBlur={onBlur}
          inputMode="tel"
          autoComplete="tel-national"
          placeholder={placeholder ?? (country.iso === "DE" ? "176 12345678" : "Number")}
          autoFocus={autoFocus}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || shownHint ? `${id}-msg` : undefined}
        />
      </div>
    </FieldShell>
  );
}

// Six single-digit boxes for a verification code. Digits only, auto-advance, paste fills all.
export function CodeField({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string | null }) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const id = useId();
  // Empty boxes are stored as spaces so the other digits keep their place.
  const slots = Array.from({ length: 6 }, (_, i) => value[i] ?? " ");
  const cells = slots.map((c) => (c === " " ? "" : c));
  const save = (chars: string[]) => onChange(chars.join("").trimEnd());

  function setAt(index: number, raw: string) {
    const typed = raw.replace(/\D/g, "");
    if (!typed) return;
    const chars = slots.slice();
    // Several digits at once (paste or autofill): spread them from here on.
    typed
      .slice(0, 6 - index)
      .split("")
      .forEach((d, offset) => (chars[index + offset] = d));
    save(chars);
    refs.current[Math.min(index + typed.length, 5)]?.focus();
  }

  return (
    <div className={`code-field ${error ? "invalid" : ""}`}>
      <div className="code-row" role="group" aria-label="6-digit code">
        {cells.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              refs.current[index] = el;
            }}
            aria-label={`Digit ${index + 1}`}
            aria-invalid={error && !digit ? true : undefined}
            aria-describedby={error ? `${id}-msg` : undefined}
            value={digit}
            inputMode="numeric"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            onChange={(e) => setAt(index, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Backspace") {
                e.preventDefault();
                const chars = slots.slice();
                if (chars[index] !== " ") chars[index] = " ";
                else if (index > 0) {
                  chars[index - 1] = " ";
                  refs.current[index - 1]?.focus();
                }
                save(chars);
              }
            }}
            onFocus={(e) => e.target.select()}
          />
        ))}
      </div>
      {error && (
        <small className="field-message" id={`${id}-msg`} role="alert">
          {error}
        </small>
      )}
    </div>
  );
}

// Radio choices plus an optional "other" text field. Typing in it switches to "other".
export function ChoiceField<V extends string>({
  label,
  name,
  options,
  value,
  onChange,
  other,
  onOtherChange,
  otherValue,
  otherPlaceholder,
  error,
}: {
  label: ReactNode;
  name: string;
  options: Array<{ value: V; label: string; hint?: string }>;
  value: V;
  onChange: (value: V) => void;
  other: string;
  onOtherChange: (text: string) => void;
  otherValue: V;
  otherPlaceholder: string;
  error?: string | null;
}) {
  const id = useId();
  return (
    <div className={`field choice-field ${error ? "invalid" : ""}`} role="radiogroup" aria-labelledby={`${id}-label`}>
      <span className="field-label" id={`${id}-label`}>
        {label}
      </span>
      {options.map((o) => (
        <label className="radio-row" key={o.value}>
          <input
            type="radio"
            name={name}
            checked={value === o.value}
            onChange={() => {
              onChange(o.value);
              onOtherChange("");
            }}
          />
          {o.hint ? (
            <span className="radio-text">
              <span>{o.label}</span>
              <small lang="de">{o.hint}</small>
            </span>
          ) : (
            <span>{o.label}</span>
          )}
        </label>
      ))}
      <input
        className={`other-input ${value === otherValue ? "active" : ""}`}
        value={other}
        placeholder={otherPlaceholder}
        aria-label="Other reason"
        aria-invalid={error ? true : undefined}
        onChange={(e) => {
          onOtherChange(e.target.value);
          // Typing here picks "other". Clearing it keeps "other" and asks for the text, instead of
          // quietly switching to another reason the user didn't pick.
          onChange(otherValue);
        }}
      />
      {error && (
        <small className="field-message" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}

// A plain radio group with no free-text option, e.g. "Frau Malone / Herr Malone / Jo Malone".
export function RadioField<V extends string>({
  label,
  name,
  options,
  value,
  onChange,
  error,
}: {
  label: ReactNode;
  name: string;
  options: Array<{ value: V; label: string }>;
  value: V;
  onChange: (value: V) => void;
  error?: string | null;
}) {
  const id = useId();
  return (
    <div className={`field choice-field ${error ? "invalid" : ""}`} role="radiogroup" aria-labelledby={`${id}-label`}>
      <span className="field-label" id={`${id}-label`}>
        {label}
      </span>
      {options.map((o) => (
        <label className="radio-row" key={o.value}>
          <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
      {error && (
        <small className="field-message" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
