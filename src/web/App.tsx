import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Me } from '../shared/types';
import { ApiFailure, api, onSignedOut } from './api';
import { Button } from './components/Button';
import { Message } from './components/Message';
import { Screen } from './components/Screen';
import { navigate, useLocation } from './router';
import { Activity } from './screens/Activity';
import { Alerts } from './screens/Alerts';
import { Changes } from './screens/Changes';
import { Day } from './screens/Day';
import { Family } from './screens/Family';
import { Help } from './screens/Help';
import { History } from './screens/History';
import { Invite } from './screens/Invite';
import { ItemForm } from './screens/ItemForm';
import { Join } from './screens/Join';
import { NoAccess } from './screens/NoAccess';
import { NotFound } from './screens/NotFound';
import { Schedule } from './screens/Schedule';
import { Setup } from './screens/Setup';
import { Today } from './screens/Today';
import { Trends } from './screens/Trends';
import { Export } from './screens/Export';
import { Report } from './screens/Report';
import { SessionContext, type Session } from './session';
import { syncClock } from './clock';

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

  if (boot.kind === 'loading') return <Screen>{null}</Screen>;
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

  if (boot.kind === 'setup') return <Setup onDone={load} />;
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
  return <SessionContext.Provider value={session}>{screen}</SessionContext.Provider>;
}
