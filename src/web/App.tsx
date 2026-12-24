import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
} from 'react';
import { realCareDate } from '../shared/report';
import type { Me } from '../shared/types';
import { ApiFailure, api, onSignedOut, prefetch } from './api';
import { Button } from './components/Button';
import { Message } from './components/Message';
import { Frame, Screen } from './components/Screen';
import { useLocation } from './router';
import { Join, SignedInLink } from './screens/Join';
import { NoAccess } from './screens/NoAccess';
import { NotFound } from './screens/NotFound';
import { Today } from './screens/Today';
import { SessionContext, type Session } from './session';
import { syncClock } from './clock';
import { markMove } from './perf';

/**
 * 003 NFR-204: screens people open now and then load on demand, so Today stays fast on a slow
 * phone. If the piece cannot be fetched (offline, or a new version replaced it), say so plainly.
 */
function onDemand<P extends object>(
  load: () => Promise<Record<string, unknown>>,
  name: string,
): ComponentType<P> & { preload: () => Promise<unknown> } {
  // NFR-209 (IMP-095): once the file is here, draw the screen straight away. Going through
  // lazy() again would suspend, and React holds a screen that suspended for 300 ms.
  let ready: ComponentType<P> | null = null;
  const preload = () =>
    load().then((m) => {
      ready ??= m[name] as ComponentType<P>;
      return m;
    });
  const Lazy = lazy(() =>
    preload().then(
      (m): { default: ComponentType<P> } => ({ default: m[name] as ComponentType<P> }),
      (): { default: ComponentType<P> } => ({
        default: () => (
          <Screen>
            <Message tone="error">This screen could not be loaded. Check the connection.</Message>
            <Button className="mt-4" onClick={() => window.location.reload()}>
              Try again
            </Button>
          </Screen>
        ),
      }),
    ),
  );
  function OnDemand(props: P) {
    // Chosen once per visit, so the screen is never swapped (and remounted) under the user.
    const [Loaded] = useState(() => ready);
    return Loaded ? <Loaded {...props} /> : <Lazy {...props} />;
  }
  OnDemand.preload = preload;
  return OnDemand;
}

const Activity = onDemand(() => import('./screens/Activity'), 'Activity');
const Alerts = onDemand(() => import('./screens/Alerts'), 'Alerts');
const Assistants = onDemand(() => import('./screens/Assistants'), 'Assistants');
const Welcome = onDemand(() => import('./screens/Alerts'), 'Welcome');
const Changes = onDemand(() => import('./screens/Changes'), 'Changes');
const Help = onDemand(() => import('./screens/Help'), 'Help');
const Invite = onDemand(() => import('./screens/Invite'), 'Invite');
const ItemForm = onDemand<{ id?: string; reading?: boolean }>(
  () => import('./screens/ItemForm'),
  'ItemForm',
);
const Setup = onDemand<{ onDone: () => Promise<void> }>(() => import('./screens/Setup'), 'Setup');
const Trends = onDemand(() => import('./screens/Trends'), 'Trends');
const Export = onDemand(() => import('./screens/Export'), 'Export');
const Report = onDemand(() => import('./screens/Report'), 'Report');
// 003 NFR-205 (IMP-073): the other tabs load on demand too, so the first screen is smaller,
// and are fetched quietly once the app is up (warmTabs), so switching to them stays instant.
const loadHistory = () => import('./screens/History');
const loadSchedule = () => import('./screens/Schedule');
const loadFamily = () => import('./screens/Family');
const loadDay = () => import('./screens/Day');
const History = onDemand(loadHistory, 'History');
const Schedule = onDemand(loadSchedule, 'Schedule');
const Family = onDemand(loadFamily, 'Family');
const Day = onDemand<{ date: string }>(loadDay, 'Day');
const TAB_SCREENS = [History, Schedule, Family, Day];

/**
 * NFR-205: opened straight onto a tab (a bookmark, a link, a reload), start that screen's file
 * and its data at once, alongside "who am I", instead of one after the other.
 */
export function startRoute(path: string): void {
  markMove(path); // NFR-213
  const go = (screen: { preload: () => Promise<unknown> }, data?: string) => {
    void screen.preload().catch(() => {});
    if (data) prefetch(data);
  };
  if (path === '/history') go(History, '/api/history');
  // 008 FR-732 (IMP-143): a date that does not exist asks the server nothing.
  else if (/^\/history\/\d{4}-\d{2}-\d{2}$/.test(path))
    go(Day, realCareDate(path.slice(9)) ? `/api${path}` : undefined);
  else if (path === '/schedule') go(Schedule, '/api/schedule');
  // 004 FR-346.
  else if (path === '/readings/new') go(ItemForm, '/api/schedule');
  else if (path === '/family') go(Family, '/api/members');
  // 003 FR-222: Today is what most launches open.
  else if (path === '/' || path === '/index.html') {
    prefetch('/api/today');
    // NFR-212 (IMP-099): Today's amber "alerts off" card comes with the doses, not after them.
    prefetch('/api/alerts/settings');
  }
}

let warmed = false;
function warmTabs() {
  if (warmed) return;
  warmed = true;
  const go = () => {
    for (const screen of TAB_SCREENS) void screen.preload().catch(() => {});
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 3000 });
  else setTimeout(go, 1500);
}

type Boot =
  | { kind: 'loading' }
  | { kind: 'in'; me: Me }
  | { kind: 'setup' }
  | { kind: 'out' }
  | { kind: 'error'; message: string };

export function App() {
  const { path } = useLocation();
  const [boot, setBoot] = useState<Boot>({ kind: 'loading' });

  const load = useCallback(async () => {
    try {
      const me = await api<Me>('GET', '/api/me');
      syncClock(me.now);
      setBoot({ kind: 'in', me });
    } catch (err) {
      if (err instanceof ApiFailure && err.code === 'not_signed_in') {
        try {
          const s = await api<{ setupNeeded: boolean }>('GET', '/api/setup/status');
          setBoot({ kind: s.setupNeeded ? 'setup' : 'out' });
        } catch (e) {
          setBoot({ kind: 'error', message: (e as Error).message });
        }
      } else {
        setBoot({ kind: 'error', message: (err as Error).message });
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => onSignedOut(() => setBoot({ kind: 'out' })), []);

  const session = useMemo<Session | null>(
    () =>
      boot.kind === 'in'
        ? { me: boot.me, refresh: load, signOut: () => setBoot({ kind: 'out' }) }
        : null,
    [boot, load],
  );

  const itemPath = path.match(/^\/schedule\/([0-9a-f-]{36})$/);
  const join = path.match(/^\/join\/([^/]+)\/?$/);
  const dayPath = path.match(/^\/history\/(\d{4}-\d{2}-\d{2})$/);

  // 003 FR-223 (IMP-072): never an empty first screen while the app finds out who this is.
  // NFR-210 (IMP-097): with the tab bar and a heading, not a bare page.
  const waiting = <Frame path={path} />;
  if (boot.kind === 'loading') return waiting;
  if (boot.kind === 'error')
    return (
      <Screen>
        <Message tone="error">{boot.message}</Message>
        <Button className="mt-4" onClick={() => void load()}>
          Try again
        </Button>
      </Screen>
    );

  if (join) {
    // Already in the circle on this phone: a good link opens the app, a bad one says so (FR-055).
    if (session) return <SignedInLink token={decodeURIComponent(join[1]!)} />;
    return <Join token={decodeURIComponent(join[1]!)} onJoined={load} />;
  }

  if (boot.kind === 'setup')
    return (
      <Suspense fallback={<Frame path="/setup" />}>
        <Setup onDone={load} />
      </Suspense>
    );
  if (!session) return <NoAccess />;
  warmTabs();

  let screen;
  if (path === '/family') screen = <Family />;
  else if (path === '/invite') screen = <Invite />;
  else if (path === '/alerts') screen = <Alerts />;
  // 014 FR-1435: only where assistants can be connected at all.
  else if (path === '/assistants' && session.me.assistants) screen = <Assistants />;
  else if (path === '/welcome') screen = <Welcome />;
  else if (path === '/help') screen = <Help />;
  else if (path === '/history') screen = <History />;
  else if (path === '/history/activity') screen = <Activity />;
  else if (path === '/trends') screen = <Trends />;
  else if (path === '/report') screen = <Report />;
  else if (path === '/export') screen = <Export />;
  else if (dayPath) screen = <Day key={dayPath[1]} date={dayPath[1]!} />;
  else if (path === '/schedule') screen = <Schedule />;
  else if (path === '/schedule/new') screen = <ItemForm key="new" />;
  // 004 FR-346: Today's "Add new" reading.
  else if (path === '/readings/new') screen = <ItemForm key="reading" reading />;
  else if (path === '/schedule/changes') screen = <Changes />;
  else if (itemPath) screen = <ItemForm key={itemPath[1]} id={itemPath[1]} />;
  else if (path === '/' || path === '/index.html') screen = <Today />;
  // 001 FR-053: an unknown address says so instead of quietly showing Today.
  else screen = <NotFound />;
  return (
    <SessionContext.Provider value={session}>
      <Suspense fallback={waiting}>{screen}</Suspense>
    </SessionContext.Provider>
  );
}
