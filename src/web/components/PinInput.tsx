import { useId, useRef, useState } from 'react';

interface Props {
  label: string;
  value: string;
  onChange: (pin: string) => void;
  onComplete?: (pin: string) => void;
  disabled?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
  big?: boolean;
}

/** One real numeric input drawn as six boxes, so screen readers and autofill see one field. */
export function PinInput({
  label,
  value,
  onChange,
  onComplete,
  disabled,
  describedBy,
  autoFocus,
  big = true,
}: Props) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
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
                i < value.length ? 'border-ink' : 'border-line'
              } ${focused && i === active ? 'outline-3 outline-offset-2 outline-link' : ''}`}
            >
              {value[i] ?? ''}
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
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            const pin = e.target.value.replace(/\D/g, '').slice(0, 6);
            onChange(pin);
            if (pin.length === 6) onComplete?.(pin);
          }}
          className="absolute inset-0 h-full w-full cursor-text opacity-0"
        />
      </div>
    </div>
  );
}
