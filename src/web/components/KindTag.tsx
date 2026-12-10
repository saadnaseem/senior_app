import type { ItemKind } from '../../shared/schedule';

/**
 * 003 FR-257, 002 FR-137 (D-025, D-027): what kind of item this is, as an icon on the kind's colour.
 * No visible word (it repeated the name, "Insulin Insulin"); screen readers hear it.
 * Medicine, Insulin and Exercise have their own pale colour; BP check and Other are outlined.
 * The colours are for telling kinds apart only: status stays on the chip.
 */
type Shown = 'medicine' | 'insulin' | 'exercise' | 'bp' | 'custom';

const svg = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.25,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  focusable: false,
  className: 'shrink-0',
};

const ICONS: Record<Shown, () => React.JSX.Element> = {
  // A capsule.
  medicine: () => (
    <svg {...svg}>
      <rect x="2.8" y="8.2" width="18.4" height="7.6" rx="3.8" transform="rotate(-45 12 12)" />
      <path d="M8.6 8.6l6.8 6.8" />
    </svg>
  ),
  // A syringe.
  insulin: () => (
    <svg {...svg}>
      <path d="M17 3l4 4M19 5l-3 3M15 6l3 3M14 7L6 15l-1 4 4-1 8-8M9 12l3 3" />
    </svg>
  ),
  // A walking figure.
  exercise: () => (
    <svg {...svg}>
      <circle cx="13" cy="4" r="1.8" />
      <path d="M7 21l3-6 3 2v4M10 15l1-5-3 1-1 3M11 10l3 3 3 1" />
    </svg>
  ),
  // A heart with a pulse line.
  bp: () => (
    <svg {...svg}>
      <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" />
      <path d="M7.5 12.5h2.5l1.2-2 1.6 3.5 1.2-1.5h2.5" />
    </svg>
  ),
  // A dot in a circle.
  custom: () => (
    <svg {...svg}>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    </svg>
  ),
};

const LOOK: Record<Shown, { word: string; className: string }> = {
  medicine: { word: 'Medicine', className: 'bg-kind-med-tint text-kind-med' },
  insulin: { word: 'Insulin', className: 'bg-kind-ins-tint text-kind-ins' },
  exercise: { word: 'Exercise', className: 'bg-kind-ex-tint text-kind-ex' },
  bp: { word: 'BP check', className: 'border-2 border-line text-muted' },
  custom: { word: 'Other', className: 'border-2 border-line text-muted' },
};

export function kindShown(kind: ItemKind, exercise?: boolean): Shown {
  return kind === 'custom' && exercise ? 'exercise' : kind;
}

export function KindTag({ kind, exercise }: { kind: ItemKind; exercise?: boolean }) {
  const shown = kindShown(kind, exercise);
  const { word, className } = LOOK[shown];
  const Icon = ICONS[shown];
  return (
    <span
      data-kind={shown}
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-body ${className}`}
    >
      <Icon />
      <span className="sr-only">{word}</span>
    </span>
  );
}
