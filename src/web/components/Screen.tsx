import { useEffect, useState, type ReactNode } from 'react';
import { api, isUnreachable, onConnectionChange } from '../api';
import { navigate } from '../router';
import { Button } from './Button';
import { FamilyTabIcon, HistoryTabIcon, ScheduleTabIcon, TodayTabIcon } from './icons';

export function Screen({ children, tabs }: { children: ReactNode; tabs?: Tab }) {
  return (
    <div
      data-screen
      className="mx-auto flex min-h-dvh max-w-[480px] flex-col md:max-w-[600px] bg-paper"
    >
      <OfflineBanner />
      <main className="flex-1 px-5 pt-6 pb-8">{children}</main>
      {tabs && <Tabs current={tabs} />}
    </div>
  );
}

type Tab = 'today' | 'history' | 'schedule' | 'family';

function Tabs({ current }: { current: Tab }) {
  const ICON = {
    today: TodayTabIcon,
    history: HistoryTabIcon,
    schedule: ScheduleTabIcon,
    family: FamilyTabIcon,
  };
  const tab = (key: Tab, label: string, href: string) => {
    const Icon = ICON[key];
    return (
      <a
        href={href}
        aria-current={current === key ? 'page' : undefined}
        onClick={(e) => {
          e.preventDefault();
          navigate(href);
        }}
        // 003 FR-253 (IMP-078): a 24px icon above the word, in the same 64px bar.
        className={`flex min-h-16 flex-col items-center justify-center gap-0.5 pt-1.5 pb-1 leading-tight font-bold ${
          current === key
            ? 'text-accent-text shadow-[inset_0_4px_0_var(--accent-text)]'
            : 'text-muted'
        }`}
      >
        <Icon filled={current === key} />
        {label}
      </a>
    );
  };
  return (
    <nav
      data-print-hide
      aria-label="Main"
      className="sticky bottom-0 grid grid-cols-4 border-t-2 border-accent-text bg-surface pb-[env(safe-area-inset-bottom)]"
    >
      {tab('today', 'Today', '/')}
      {tab('history', 'History', '/history')}
      {tab('schedule', 'Schedule', '/schedule')}
      {tab('family', 'Family', '/family')}
    </nav>
  );
}

export function Heading({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <header>
      <h1 className="text-heading font-extrabold tracking-tight">{children}</h1>
      {sub && <p className="mt-2 text-muted">{sub}</p>}
    </header>
  );
}

/**
 * 003 FR-215 (improvements IMP-008): while a screen's data has not arrived, say so in words, so
 * an empty screen never reads as "nothing due". If loading failed (the error itself is shown by
 * the screen), offer Try again.
 */
export function Loading({
  show,
  error,
  onRetry = () => window.location.reload(),
}: {
  show: boolean;
  error?: string | null;
  onRetry?: () => void;
}) {
  if (!show) return null;
  if (error) {
    return (
      <Button variant="ghost" className="mt-4" onClick={onRetry}>
        Try again
      </Button>
    );
  }
  return (
    <p role="status" className="mt-6 text-title font-bold">
      Loading…
    </p>
  );
}

/**
 * 003 FR-220 (improvements IMP-063): while the phone is offline, or the last request could not
 * reach the server, say so at the top of every screen, before anyone taps.
 */
export function OfflineBanner() {
  const [offline, setOffline] = useState(
    () => (typeof navigator !== 'undefined' && !navigator.onLine) || isUnreachable(),
  );
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine || isUnreachable());
    // Back online: one small request settles whether the server can be reached again.
    const back = () => {
      update();
      void api('GET', '/api/me').catch(() => {});
    };
    window.addEventListener('online', back);
    window.addEventListener('offline', update);
    const off = onConnectionChange(update);
    return () => {
      window.removeEventListener('online', back);
      window.removeEventListener('offline', update);
      off();
    };
  }, []);
  if (!offline) return null;
  return (
    <div
      role="status"
      data-print-hide
      className="sticky top-0 z-10 bg-over-tint px-5 py-3 font-bold text-over-text"
    >
      No connection. Nothing you tap will be saved until it is back.
    </div>
  );
}
