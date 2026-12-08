import { useId, useRef, useState } from 'react';

interface Props {
  label: string;
  value: string;
  onChange: (pin: string) => void;
  disabled?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
  big?: boolean;
  /** 003 FR-250: marks the field so focus can go to it after a failed submit. */
  invalid?: boolean;
}

/**
 * One real numeric input drawn as six boxes, so screen readers and autofill see one field.
 * FR-025: digits show as dots unless "Show PIN" is on; nothing submits by itself.
 */
export function PinInput({
  label,
  value,
  onChange,
  disabled,
  describedBy,
  autoFocus,
  big = true,
  invalid,
}: Props) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const active = Math.min(value.length, 5);
  return (
    <div className="mt-6">
      <label htmlFor={id} className={`block font-bold ${big ? 'text-title' : ''}`}>
        {label}
      </label>
      <div className="relative mt-4" onClick={() => ref.current?.focus()}>
        <div className="grid grid-cols-6 gap-2" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div
              key={i}
              className={`flex h-16 items-center justify-center rounded-xl border-2 bg-surface font-mono text-pin font-bold ${
                i < value.length ? 'border-ink' : 'border-muted'
              } ${focused && i === active ? 'outline-3 outline-offset-2 outline-link' : ''}`}
            >
              {value[i] === undefined ? '' : shown ? value[i] : '•'}
            </div>
          ))}
        </div>
        <input
          ref={ref}
          id={id}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={6}
          value={value}
          disabled={disabled}
          autoFocus={autoFocus}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            const pin = e.target.value.replace(/\D/g, '').slice(0, 6);
            onChange(pin);
          }}
          className="absolute inset-0 h-full w-full cursor-text opacity-0"
        />
      </div>
      <button
        type="button"
        aria-pressed={shown}
        onClick={() => setShown((v) => !v)}
        className="mt-2 min-h-12 font-bold text-link underline"
      >
        {shown ? 'Hide PIN' : 'Show PIN'}
      </button>
    </div>
  );
}
