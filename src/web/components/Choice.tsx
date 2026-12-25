import { useId } from 'react';

/**
 * One-of-several choice drawn as full-width rows, each with a real radio circle: empty when not
 * chosen, filled when chosen (002 FR-150, improvements IMP-059). Rows are at least 56px tall.
 * IMP-355 (owner 2026-12-24): ink everywhere, never the accent blue: a 2px ink border, and the
 * chosen row is ink with on-ink words (16.8:1 light, 16.2:1 dark).
 */
export function Choice<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  error,
  hint,
}: {
  legend: string;
  name: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
  error?: string;
  hint?: string;
}) {
  const errId = useId();
  const hintId = useId();
  const described = [hint ? hintId : '', error ? errId : ''].filter(Boolean).join(' ');
  return (
    <fieldset className="mt-5" aria-describedby={described || undefined}>
      <legend className="font-bold">{legend}</legend>
      {hint && (
        <p id={hintId} className="text-muted">
          {hint}
        </p>
      )}
      <div className="mt-2 grid gap-3">
        {options.map((o, i) => {
          const on = value === o.value;
          return (
            <label
              key={o.value}
              className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 border-ink px-4 py-2 text-button font-bold ${
                on ? 'bg-ink text-on-ink' : 'bg-surface text-ink'
              } has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-link`}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={on}
                onChange={() => onChange(o.value)}
                // 003 FR-250: the first option takes focus when the group has an error.
                aria-invalid={error && i === 0 ? true : undefined}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                data-radio={on ? 'on' : 'off'}
                className="flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-current"
              >
                {on && <span className="size-3 rounded-full bg-current" />}
              </span>
              {o.label}
            </label>
          );
        })}
      </div>
      {error && (
        <p id={errId} role="alert" className="mt-2 font-bold text-over-text">
          {error}
        </p>
      )}
    </fieldset>
  );
}
