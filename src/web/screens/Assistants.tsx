// 014 FR-1401, FR-1405: whether AI assistants can be connected, and which are.
import { useCallback, useEffect, useState } from 'react';
import type { AgentConnection, AgentSettings } from '../../shared/agent';
import { api, messageOf } from '../api';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Heading, Loading, Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { ago } from '../format';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';

type Asking = { kind: 'on' } | { kind: 'off' } | { kind: 'cut'; which: AgentConnection } | null;

/** The list with one gone, or the setting changed, without waiting for the next read. */
const without = (s: AgentSettings, id: string): AgentSettings => ({
  ...s,
  connections: s.connections.filter((c) => c.id !== id),
});

export function Assistants() {
  useTitle('AI assistants');
  const { me } = useSession();
  const dad = me.circle.recipientName;
  const isAdmin = me.member.isAdmin;
  const [settings, setSettings] = useState<AgentSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    try {
      setSettings(await api<AgentSettings>('GET', '/api/agents'));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function run(fn: () => Promise<string>) {
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      setNotice(await fn());
    } catch (err) {
      setError(messageOf(err));
      // Someone else may have changed it: show what is there now, and keep the reason.
      await api<AgentSettings>('GET', '/api/agents').then(setSettings, () => {});
    } finally {
      setPending(false);
      setAsking(null);
    }
  }

  const turn = (enabled: boolean) =>
    run(async () => {
      await api('POST', '/api/agents/setting', { enabled });
      setSettings((s) => s && { ...s, enabled });
      return enabled ? 'AI assistants are on.' : 'AI assistants are off.';
    });

  const cut = (c: AgentConnection) =>
    run(async () => {
      await api('DELETE', `/api/agents/${c.id}`);
      setSettings((s) => s && without(s, c.id));
      return `${c.clientName} is disconnected.`;
    });

  const list = settings?.connections ?? [];
  return (
    <Screen tabs="family">
      <button
        type="button"
        onClick={() => navigate('/family')}
        className="min-h-12 font-bold text-link underline"
      >
        Back to Family
      </button>
      <Heading sub={`Ask an assistant, such as Claude, about ${dad}'s day.`}>AI assistants</Heading>
      {error && (
        <Message tone="error" reveal>
          {error}
        </Message>
      )}
      <Loading show={!settings} error={error} onRetry={() => void load()} shape="card" />
      {notice && (
        <Message tone="success" reveal>
          {notice}
        </Message>
      )}

      {settings && (
        <>
          <section
            className="mt-6 rounded-xl border-2 border-line bg-surface px-5 py-5"
            aria-labelledby="switch-h"
          >
            <h2 id="switch-h" className="text-title font-bold">
              {settings.enabled ? 'AI assistants are on' : 'AI assistants are off'}
            </h2>
            <p className="mt-2">
              {settings.enabled
                ? `Anyone in the family can connect their own assistant. It can read ${dad}'s chart and log readings.`
                : `No assistant can read ${dad}'s chart.`}
            </p>
            {isAdmin ? (
              <Button
                variant={settings.enabled ? 'danger' : 'primary'}
                className="mt-4"
                onClick={() => setAsking({ kind: settings.enabled ? 'off' : 'on' })}
              >
                {settings.enabled ? 'Turn off' : 'Turn on'}
              </Button>
            ) : (
              <p className="mt-2 text-muted">Only an admin can turn them on or off.</p>
            )}
          </section>

          {settings.enabled && (
            <section className="mt-6" aria-labelledby="how-h">
              <h2 id="how-h" className="text-title font-bold">
                Connect one
              </h2>
              <ol className="mt-2 list-decimal space-y-1 pl-6">
                <li>In the assistant&apos;s settings, add a custom connector.</li>
                <li>
                  Give it this address:{' '}
                  <span className="block font-bold break-all select-all">
                    {window.location.origin}/mcp
                  </span>
                </li>
                <li>It opens the care chart in this browser. Check your name, then tap Allow.</li>
              </ol>
            </section>
          )}

          <section className="mt-6" aria-labelledby="list-h">
            <h2 id="list-h" className="text-title font-bold">
              Connected
            </h2>
            {list.length === 0 ? (
              <p className="mt-2 text-muted">
                {isAdmin ? 'No assistant is connected.' : 'You have no assistant connected.'}
              </p>
            ) : (
              <ul className="-mx-5 mt-2 border-t border-line">
                {list.map((c) => (
                  <li
                    key={c.id}
                    className="flex min-h-[72px] flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-title font-bold break-words">{c.clientName}</p>
                      <p className="break-words">{c.mine ? 'Yours' : `${c.memberName}'s`}</p>
                      <p className="text-muted">
                        Connected {ago(c.connectedAt)} ·{' '}
                        {c.lastUsedAt ? `last used ${ago(c.lastUsedAt)}` : 'not used yet'}
                      </p>
                    </div>
                    <Button
                      small
                      variant="danger"
                      aria-label={`Disconnect ${c.clientName}, ${c.mine ? 'yours' : `${c.memberName}'s`}`}
                      onClick={() => setAsking({ kind: 'cut', which: c })}
                    >
                      Disconnect
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {list.length > 0 && !settings.enabled && (
              <p className="mt-3 text-muted">
                Stopped while AI assistants are off. They work again if an admin turns them on.
              </p>
            )}
            <p className="mt-3 text-muted">A new family PIN disconnects every assistant.</p>
          </section>
        </>
      )}

      {asking?.kind === 'on' && (
        <Ask
          title="Turn on AI assistants?"
          button="Turn on"
          pending={pending && 'Turning on…'}
          onYes={() => void turn(true)}
          onClose={() => setAsking(null)}
        >
          Family members can then connect their own assistant. What it reads about {dad}, such as
          medicine names, readings and notes, goes to the company that runs the assistant.
        </Ask>
      )}
      {asking?.kind === 'off' && (
        <Ask
          title="Turn off AI assistants?"
          button="Turn off"
          danger
          pending={pending && 'Turning off…'}
          onYes={() => void turn(false)}
          onClose={() => setAsking(null)}
        >
          Every assistant stops at once, for the whole family. They stay in the list and work again
          if you turn this back on.
        </Ask>
      )}
      {asking?.kind === 'cut' && (
        <Ask
          title={`Disconnect ${asking.which.clientName}?`}
          button={`Disconnect ${asking.which.clientName}`}
          danger
          pending={pending && 'Disconnecting…'}
          onYes={() => void cut(asking.which)}
          onClose={() => setAsking(null)}
        >
          {asking.which.mine ? 'Your' : `${asking.which.memberName}'s`} assistant can no longer read{' '}
          {dad}&apos;s chart. To use it again, connect it again.
        </Ask>
      )}
    </Screen>
  );
}

function Ask({
  title,
  button,
  danger = false,
  pending,
  onYes,
  onClose,
  children,
}: {
  title: string;
  button: string;
  danger?: boolean;
  pending: string | false;
  onYes: () => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="mt-2 break-words">{children}</p>
      <Button
        variant={danger ? 'danger-solid' : 'primary'}
        className="mt-6 break-words"
        pendingLabel={pending}
        onClick={onYes}
      >
        {button}
      </Button>
      <Button data-autofocus variant="ghost" className="mt-3" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}
