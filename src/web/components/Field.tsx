import {
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  /** 003 FR-255 (IMP-084): the most characters allowed; shows a live "12/40" and stops typing there. */
  limit?: number;
  /** 002 FR-148 (IMP-273): said beside the counter once the limit is reached. */
  full?: string;
}

export function Field({
  label,
  hint,
  error: given,
  limit,
  full,
  className = '',
  onChange,
  ...input
}: Props) {
  const id = useId();
  // 003 FR-219 (improvements IMP-019): once the person changes the field, its old error goes
  // away; the next submit shows whatever is still wrong.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const reset = () => setDismissed(null);
    form.addEventListener('submit', reset);
    return () => form.removeEventListener('submit', reset);
  }, []);
  const error = given && given !== dismissed ? given : null;
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const countId = limit ? `${id}-count` : undefined;
  const used = limit ? [...String(input.value ?? '')].length : 0;
  return (
    <div className="mt-5">
      <label htmlFor={id} className="block font-bold">
        {label}
      </label>
      {hint && (
        <p id={hintId} className="text-muted">
          {hint}
        </p>
      )}
      <input
        ref={ref}
        id={id}
        onChange={(e) => {
          if (given) setDismissed(given);
          onChange?.(e);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, errId, countId].filter(Boolean).join(' ') || undefined}
        className={`mt-2 block min-h-14 w-full rounded-xl border-2 border-ink bg-surface px-4 text-button text-ink placeholder:text-muted ${className}`}
        {...input}
        {...(limit ? { maxLength: limit } : {})}
      />
      {limit && (
        <p
          id={countId}
          className={`mt-1 text-right tabular-nums ${used >= limit ? 'font-bold text-ink' : 'text-muted'}`}
        >
          <span className="sr-only">Characters used: </span>
          {full && used >= limit ? full : `${used}/${limit}`}
        </p>
      )}
      {error && (
        <p id={errId} role="alert" className="mt-2 font-bold text-over-text">
          {error}
        </p>
      )}
    </div>
  );
}
