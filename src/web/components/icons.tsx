const base = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  focusable: false,
  className: 'shrink-0',
};

export const CheckIcon = () => (
  <svg {...base}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
export const AlertIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M12 7v6M12 17h.01" />
  </svg>
);
/** A warning triangle: the amber attention card (007 FR-613). */
export const WarnIcon = () => (
  <svg {...base}>
    <path d="M12 3.5L2.5 20h19L12 3.5z" />
    <path d="M12 10v4.5M12 17.5h.01" />
  </svg>
);
export const PlusIcon = () => (
  <svg {...base}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);
export const ChevronIcon = () => (
  <svg {...base}>
    <path d="M9 5l7 7-7 7" />
  </svg>
);
export const ClockIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M12 7v5l3 2" />
  </svg>
);
/** 003 FR-251: Due now. */
export const BellIcon = () => (
  <svg {...base}>
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" />
    <path d="M10 20.5a2 2 0 0 0 4 0" />
  </svg>
);
/** 003 FR-251: Skipped, a crossed-out circle. */
export const SkipIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M5.3 18.7L18.7 5.3" />
  </svg>
);
/** 017 FR-1710: Speak, a microphone. */
export const MicIcon = () => (
  <svg {...base}>
    <rect x="9" y="2.5" width="6" height="11.5" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3.5M8.5 21.5h7" />
  </svg>
);
/** 019 FR-1902: Companion, a speech bubble. */
export const TalkIcon = () => (
  <svg {...base}>
    <path d="M4 4.5h16a1.5 1.5 0 011.5 1.5v9.5A1.5 1.5 0 0120 17h-8l-5 4v-4H4a1.5 1.5 0 01-1.5-1.5V6A1.5 1.5 0 014 4.5z" />
    <path d="M8 9h8M8 12.5h5" />
  </svg>
);
/** 001 FR-052: Help. */
export const HelpIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.6v.6M12 17h.01" />
  </svg>
);

/**
 * 003 FR-253 (IMP-078): tab bar icons. They sit above the tab's word and never replace it; the
 * current tab's icon is filled.
 */
const tab = (filled: boolean) => ({
  ...base,
  fill: filled ? 'currentColor' : 'none',
  fillOpacity: filled ? 0.25 : undefined,
  strokeWidth: 2.25,
});
export const TodayTabIcon = ({ filled = false }: { filled?: boolean }) => (
  <svg {...tab(filled)}>
    <rect x="4" y="3.5" width="16" height="17" rx="2" />
    <path d="M8 9.5l2 2 3.5-3.5M8 15.5h8" fill="none" />
  </svg>
);
export const HistoryTabIcon = ({ filled = false }: { filled?: boolean }) => (
  <svg {...tab(filled)}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" fill="none" />
  </svg>
);
export const ScheduleTabIcon = ({ filled = false }: { filled?: boolean }) => (
  <svg {...tab(filled)}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
    <path d="M3.5 10h17M8 3v4M16 3v4" fill="none" />
  </svg>
);
export const FamilyTabIcon = ({ filled = false }: { filled?: boolean }) => (
  <svg {...tab(filled)}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6z" />
    <path d="M16 4.8a3.5 3.5 0 010 6.4M18 14.4c2 .8 3.5 2.8 3.5 5.6" fill="none" />
  </svg>
);
/** 015 FR-1501: a cross in a rounded square, for Emergency info. */
export const EmergencyIcon = () => (
  <svg {...base}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
    <path d="M12 8v8M8 12h8" />
  </svg>
);
/** 015 FR-1504: a phone handset, for tap-to-call. */
export const PhoneIcon = () => (
  <svg {...base}>
    <path d="M5 4h3.5l1.5 4-2 1.5a11 11 0 006.5 6.5l1.5-2 4 1.5V19a1.5 1.5 0 01-1.5 1.5A15.5 15.5 0 013.5 5.5 1.5 1.5 0 015 4z" />
  </svg>
);
