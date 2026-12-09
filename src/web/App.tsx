import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
} from 'react';
import type { Me } from '../shared/types';
import { ApiFailure, api, onSignedOut } from './api';
import { Button } from './components/Button';
import { Message } from './components/Message';
import { Loading, Screen } from './components/Screen';
import { navigate, useLocation } from './router';
import { Day } from './screens/Day';
import { Family } from './screens/Family';
import { History } from './screens/History';
import { Join } from './screens/Join';
import { NoAccess } from './screens/NoAccess';
import { NotFound } from './screens/NotFound';
import { Schedule } from './screens/Schedule';
import { Today } from './screens/Today';
import { SessionContext, type Session } from './session';
import { syncClock } from './clock';

/**
 * 003 NFR-204: screens people open now and then load on demand, so Today stays fast on a slow
 * phone. If the piece cannot be fetched (offline, or a new version replaced it), say so plainly.
 */
function onDemand<P extends object>(
  load: () => Promise<Record<string, unknown>>,
  name: string,
): ComponentType<P> {
  return lazy(() =>
    load().then(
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
}

const Activity = onDemand(() => import('./screens/Activity'), 'Activity');
const Alerts = onDemand(() => import('./screens/Alerts'), 'Alerts');
const Changes = onDemand(() => import('./screens/Changes'), 'Changes');
const Help = onDemand(() => import('./screens/Help'), 'Help');
const Invite = onDemand(() => import('./screens/Invite'), 'Invite');
const ItemForm = onDemand<{ id?: string }>(() => import('./screens/ItemForm'), 'ItemForm');
const Setup = onDemand<{ onDone: () => Promise<void> }>(() => import('./screens/Setup'), 'Setup');
const Trends = onDemand(() => import('./screens/Trends'), 'Trends');
const Export = onDemand(() => import('./screens/Export'), 'Export');
const Report = onDemand(() => import('./screens/Report'), 'Report');

const waiting = (
  <Screen>
    <Loading show />
  </Screen>
);

type Boot =
  | { kind: 'loading' }
  | { kind: 'in'; me: Me }
  | { kind: 'setup' }
  | { kind: 'out' }
  | { kind: 'error'; message: string };

function Redirect({ to }: { to: string }) {
  useEffect(() => navigate(to, { replace: true }), [to]);
  return null;
}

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
    // Already in the circle on this phone: the link just opens the app.
    if (session) return <Redirect to="/" />;
    return <Join token={decodeURIComponent(join[1]!)} onJoined={load} />;
  }

  if (boot.kind === 'setup')
    return (
      <Suspense fallback={waiting}>
        <Setup onDone={load} />
      </Suspense>
    );
  if (!session) return <NoAccess />;

  let screen;
  if (path === '/family') screen = <Family />;
  else if (path === '/invite') screen = <Invite />;
  else if (path === '/alerts') screen = <Alerts />;
  else if (path === '/help') screen = <Help />;
  else if (path === '/history') screen = <History />;
  else if (path === '/history/activity') screen = <Activity />;
  else if (path === '/trends') screen = <Trends />;
  else if (path === '/report') screen = <Report />;
  else if (path === '/export') screen = <Export />;
  else if (dayPath) screen = <Day key={dayPath[1]} date={dayPath[1]!} />;
  else if (path === '/schedule') screen = <Schedule />;
  else if (path === '/schedule/new') screen = <ItemForm key="new" />;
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
