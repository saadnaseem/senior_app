import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'ghost' | 'danger' | 'danger-solid';

const variants: Record<Variant, string> = {
  // IMP-176: the edge is the accent text colour: the same blue in light; in dark #9cc4f2, so the
  // button's boundary is 3:1 or more on surface as well as paper (it was 2.73:1 on a sheet).
  primary: 'bg-accent text-on-accent border-accent-text',
  ghost: 'bg-transparent text-accent-text border-accent-text',
  danger: 'bg-transparent text-over-text border-over-text',
  'danger-solid': 'bg-over text-on-status border-over',
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  small?: boolean;
  /** While true the button is disabled and shows this text instead. */
  pendingLabel?: string | false;
  children: ReactNode;
}

export function Button({
  variant = 'primary',
  small = false,
  pendingLabel = false,
  children,
  className = '',
  disabled,
  type = 'button',
  ...rest
}: Props) {
  const size = small ? 'min-h-12 px-4 text-body' : 'min-h-[60px] w-full px-5 text-button';
  return (
    <button
      type={type}
      disabled={disabled || Boolean(pendingLabel)}
      aria-busy={pendingLabel ? true : undefined}
      className={`inline-flex items-center justify-center gap-2.5 rounded-xl border-2 font-bold disabled:opacity-50 ${size} ${variants[variant]} ${className}`}
      {...rest}
    >
      {pendingLabel || children}
    </button>
  );
}
