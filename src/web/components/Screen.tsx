import type { ReactNode } from 'react';
import { navigate } from '../router';
import { Button } from './Button';

export function Screen({ children, tabs }: { children: ReactNode; tabs?: Tab }) {
  return (
    <div data-screen className="mx-auto flex min-h-dvh max-w-[480px] flex-col bg-paper">
      <main className="flex-1 px-5 pt-6 pb-8">{children}</main>
      {tabs && <Tabs current={tabs} />}
    </div>
  );
}

type Tab = 'today' | 'history' | 'schedule' | 'family';

function Tabs({ current }: { current: Tab }) {
  const tab = (key: Tab, label: string, href: string) => (
    <a
      href={href}
      aria-current={current === key ? 'page' : undefined}
      onClick={(e) => {
        e.preventDefault();
        navigate(href);
      }}
      className={`flex min-h-16 items-center justify-center font-bold ${
        current === key ? 'text-ink shadow-[inset_0_4px_0_var(--ink)]' : 'text-muted'
      }`}
    >
      {label}
    </a>
  );
  return (
    <nav
      data-print-hide
      aria-label="Main"
      className="sticky bottom-0 grid grid-cols-4 border-t-2 border-ink bg-surface pb-[env(safe-area-inset-bottom)]"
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
