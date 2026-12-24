import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { api, isUnreachable, onConnectionChange } from '../api';
import { navigate } from '../router';
import { slideIn, useTabSwipe } from '../swipe';
import { Button } from './Button';
import { FamilyTabIcon, HistoryTabIcon, ScheduleTabIcon, TodayTabIcon } from './icons';

/** 003 FR-288: the page whose heading had the focus; the first page opened is left alone. */
let landed = typeof location === 'undefined' ? '' : location.pathname;
let moved = false;

/**
 * 003 FR-288 (IMP-259): after a move to another screen, focus goes to its heading. A screen can
 * be drawn twice on the way (the frame while its file loads, then itself), and the first one takes
 * the focus with it when it goes, so each new one asks again.
 */
function useHeadingFocus(main: RefObject<HTMLElement | null>) {
  const done = useRef(false);
  useEffect(() => {
    if (location.pathname !== landed) {
      landed = location.pathname;
      moved = true;
      done.current = false;
    }
    if (!moved || done.current) return;
    const h1 = main.current?.querySelector<HTMLElement>('h1');
    if (!h1) return; // drawn later, once its data is here
    done.current = true;
    const at = document.activeElement;
    // A field or a sheet that already has the focus keeps it.
    if (at?.closest('dialog[open]') || (at !== h1 && main.current?.contains(at))) return;
    h1.tabIndex = -1;
    h1.focus({ preventScroll: true });
  });
}

export function Screen({ children, tabs }: { children: ReactNode; tabs?: Tab }) {
  const main = useRef<HTMLElement>(null);
  useHeadingFocus(main);
  // 003 FR-277: after a swipe, this tab's page slides in from the side.
  useLayoutEffect(() => slideIn(main.current), []);
  return (
    <div
      data-screen
      // overflow-x-clip: a page sliding sideways never makes the window scroll sideways.
      className="mx-auto flex min-h-dvh max-w-[480px] flex-col overflow-x-clip md:max-w-[600px] bg-paper"
    >
      <OfflineBanner />
      <main ref={main} className="flex-1 px-5 pt-6 pb-8">
        {children}
      </main>
      {tabs && <Tabs current={tabs} />}
    </div>
  );
}

export type Tab = 'today' | 'history' | 'schedule' | 'family';

function Tabs({ current }: { current: Tab }) {
  useTabSwipe(); // 003 FR-277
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
        {/* 003 FR-268: the words are 18px, and stop at 20px at the larger text sizes, so "Schedule" and
            "Family" never touch (styles.css .tab-word). */}
        <span className="tab-word">{label}</span>
      </a>
    );
  };
  return (
    <nav
      data-print-hide
      aria-label="Main"
      // 003 FR-274 (IMP-145): under 480px tall it scrolls with the page, so it never covers rows.
      className="tab-bar sticky bottom-0 z-10 [@media(max-height:479px)]:static border-t-2 border-accent-text bg-surface pb-[env(safe-area-inset-bottom)]"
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
 * the screen), offer Try again. NFR-210/NFR-212 (IMP-097, IMP-099): under the word, still grey
 * rows about the size of real ones, so the screen keeps its shape and nothing jumps on arrival.
 */
export function Loading({
  show,
  error,
  onRetry = () => window.location.reload(),
  retryLabel = 'Try again',
  rows = 3,
  shape = 'dose',
}: {
  show: boolean;
  error?: string | null;
  onRetry?: () => void;
  retryLabel?: string;
  rows?: number;
  /**
   * NFR-214 (IMP-160): the grey shapes follow the screen: dose rows with a button (Today, a day),
   * rows with a time column (Schedule), plain two-line rows (History, Family, changes), chart
   * blocks (Trends) or a card.
   */
  shape?: SkeletonShape;
}) {
  if (!show) return null;
  if (error) {
    return (
      <Button variant="ghost" className="mt-4" onClick={onRetry}>
        {retryLabel}
      </Button>
    );
  }
  return (
    <div className="mt-6" data-skeleton={shape}>
      <p role="status" className="text-title font-bold">
        Loading…
      </p>
      {shape === 'chart' ? (
        <div aria-hidden="true">
          {Array.from({ length: Math.min(rows, 2) }, (_, i) => (
            <div key={i} className="mt-6">
              <div className="h-7 w-1/2 rounded bg-line" />
              <div className="mt-2 h-5 w-3/4 rounded bg-line/70" />
              <div className="mt-3 h-48 rounded-xl bg-line/50" />
            </div>
          ))}
        </div>
      ) : shape === 'card' ? (
        <div
          aria-hidden="true"
          className="mt-4 rounded-xl border-2 border-line bg-surface px-5 py-5"
        >
          <div className="h-7 w-1/2 rounded bg-line" />
          <div className="mt-3 h-5 w-4/5 rounded bg-line/70" />
          <div className="mt-2 h-5 w-3/5 rounded bg-line/70" />
          <div className="mt-4 h-12 w-44 rounded-xl bg-line/50" />
        </div>
      ) : (
        <ul aria-hidden="true" className="mt-4 border-t border-line">
          {Array.from({ length: rows }, (_, i) => (
            <li key={i} className="flex gap-4 border-b border-line bg-surface px-5 py-3">
              {(shape === 'dose' || shape === 'timed') && (
                <div className="w-[7.5rem] shrink-0 pt-1">
                  <div className="h-6 w-20 rounded bg-line" />
                </div>
              )}
              <div className="flex-1 pt-1">
                <div className="h-6 w-3/5 rounded bg-line" />
                <div className="mt-2 h-5 w-2/5 rounded bg-line/70" />
                {shape === 'dose' && <div className="mt-3 h-12 w-32 rounded-lg bg-line/50" />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export type SkeletonShape = 'dose' | 'timed' | 'line' | 'chart' | 'card';

/** NFR-214: which skeleton a path's screen gets while its file loads. */
export function shapeFor(path: string): SkeletonShape {
  if (path === '/' || /^\/history\/\d{4}-/.test(path)) return 'dose';
  if (path === '/schedule') return 'timed';
  if (/^\/trends(\/|$)/.test(path)) return 'chart';
  if (/^\/schedule\/(new|[^/]+\/edit)/.test(path)) return 'card';
  if (/^\/(report|export|alerts|help|invite|welcome)(\/|$)/.test(path)) return 'card';
  return 'line';
}

/**
 * NFR-211 (IMP-098): the screen is showing what it showed before, and a fresh answer is on its
 * way. Said in words, so nobody acts on it thinking it is up to the minute.
 */
export function Updating({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p role="status" className="mt-2 font-bold text-muted" data-updating>
      Updating…
    </p>
  );
}

/**
 * NFR-212 (IMP-099): Today's status band, before its answer: a neutral block of the band's
 * height, so the band does not push the heading down when it arrives.
 */
export function BandSkeleton() {
  return (
    <div aria-hidden="true" data-band-skeleton className="-mx-5 -mt-6 bg-surface px-5 pt-6 pb-5">
      {/* The headline (2rem × 1.15) and its detail line, like the real band. */}
      <div className="h-[2.3rem] w-3/4 rounded bg-line" />
      <div className="mt-1 h-8 w-1/2 rounded bg-line/70" />
    </div>
  );
}

/** NFR-212: the date and place line under Today's heading, before it is known (two lines). */
export function DateLineSkeleton() {
  return (
    <div aria-hidden="true" className="mt-1 h-12 pt-1" data-dateline-skeleton>
      <div className="h-5 w-4/5 rounded bg-line/70" />
    </div>
  );
}

/** NFR-210 (IMP-097): which tab a path belongs to, for the frame shown while it loads. */
export function tabFor(path: string): Tab | undefined {
  if (path === '/' || path === '/index.html' || path === '/emergency' || path === '/companion')
    return 'today';
  if (/^\/(history|trends|report|export)(\/|$)/.test(path)) return 'history';
  if (/^\/schedule(\/|$)/.test(path)) return 'schedule';
  if (/^\/(family|invite|alerts|help)(\/|$)/.test(path)) return 'family';
  return undefined;
}

const FRAME_TITLE: Record<Tab, string | null> = {
  today: null, // the recipient's name, known once "who am I" answers
  history: 'History',
  schedule: 'Schedule',
  family: 'Family',
};

/**
 * NFR-210 (IMP-097): what shows while the app starts or a screen's file loads: the tab bar,
 * a heading (or a grey bar where the name goes) and skeleton rows, never a bare page.
 */
export function Frame({ path }: { path: string }) {
  const tab = tabFor(path);
  const title =
    path === '/emergency'
      ? 'Emergency info'
      : path === '/companion'
        ? 'Companion'
        : tab && path === `/${tab}`
          ? FRAME_TITLE[tab]
          : null;
  const home = tab === 'today' && path !== '/emergency' && path !== '/companion';
  return (
    <Screen tabs={tab}>
      {home && <BandSkeleton />}
      {title ? (
        <Heading>{title}</Heading>
      ) : (
        <div
          aria-hidden="true"
          className={`h-[2.2rem] w-48 rounded bg-line ${tab === 'today' ? 'mt-6' : ''}`}
          data-heading-skeleton
        />
      )}
      {home && <DateLineSkeleton />}
      <Loading show shape={shapeFor(path)} />
    </Screen>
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
