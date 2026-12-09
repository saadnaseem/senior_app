import { useCallback, useEffect, useState } from 'react';
import type { AlertSettings } from '../../shared/types';
import { api, messageOf } from '../api';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Heading, Loading, Screen } from '../components/Screen';
import { pushState, resync, turnOff, turnOn, type PushState } from '../push';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';

/** Alert settings: this phone (FR-601 – FR-604) and the family Telegram group (FR-501 – FR-504). */
export function Alerts() {
  useTitle('Alerts');
  const { me } = useSession();
  const dad = me.circle.recipientName;
  const [settings, setSettings] = useState<AlertSettings | null>(null);
  const [phone, setPhone] = useState<PushState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [groups, setGroups] = useState<{ id: string; title: string }[] | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, p] = await Promise.all([
        api<AlertSettings>('GET', '/api/alerts/settings'),
        pushState(),
      ]);
      // 007 FR-610: a phone that says "on" must be on the server's list too.
      if (p === 'on') await resync().catch(() => {});
      setSettings(s);
      setPhone(p);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function run(what: string, fn: () => Promise<void>) {
    setPending(what);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setPending(null);
    }
  }

  const isAdmin = me.member.isAdmin;
  const tg = settings?.telegram;

  return (
    <Screen tabs="family">
      <button
        type="button"
        onClick={() => navigate('/family')}
        className="min-h-12 font-bold text-link underline"
      >
        Back to Family
      </button>
      <Heading sub={`Who gets told when ${dad}'s doses are due or late.`}>Alerts</Heading>
      {error && <Message tone="error">{error}</Message>}
      <Loading show={!settings || !phone} error={error} onRetry={() => void load()} />
      {notice && <Message tone="success">{notice}</Message>}
      {settings && (
        <Coverage
          dad={dad}
          coverage={settings.coverage}
          isAdmin={isAdmin}
          pending={pending}
          onTestAll={() =>
            run('test-all', async () => {
              const r = await api<{ phones: number; telegram: number; failed: number }>(
                'POST',
                '/api/alerts/test-all',
              );
              const where = [
                r.phones > 0 && `${r.phones} ${r.phones === 1 ? 'phone' : 'phones'}`,
                r.telegram > 0 && 'the Telegram group',
              ].filter(Boolean);
              if (where.length) setNotice(`Test alert sent to ${where.join(' and ')}.`);
              if (r.failed > 0 || !where.length)
                setError(
                  r.failed > 0
                    ? `The test alert did not reach ${r.failed} ${r.failed === 1 ? 'place' : 'places'}.`
                    : 'There is nowhere to send a test alert yet.',
                );
              await load();
            })
          }
        />
      )}

      <section className="mt-6 rounded-xl border-2 border-line bg-surface px-5 py-5">
        <h2 className="text-title font-bold">This phone</h2>
        {settings && phone && (
          <PhonePart
            state={phone}
            publicKey={settings.push.publicKey}
            pending={pending}
            onOn={() =>
              run('on', async () => {
                const s = await turnOn(settings.push.publicKey!);
                setPhone(s);
                if (s === 'on') setNotice('Alerts are on for this phone.');
                await load();
              })
            }
            onTest={() =>
              run('test', async () => {
                const r = await api<{ sent: number; failed: number }>(
                  'POST',
                  '/api/alerts/push/test',
                );
                if (r.sent > 0) setNotice('Test alert sent. It should arrive in a few seconds.');
                else setError('The test alert could not be sent. Turn alerts off and on again.');
              })
            }
            onOff={() =>
              run('off', async () => {
                setPhone(await turnOff());
                setNotice('Alerts are off for this phone.');
                await load();
              })
            }
          />
        )}
      </section>

      <section className="mt-4 rounded-xl border-2 border-line bg-surface px-5 py-5">
        <h2 className="text-title font-bold">Family Telegram group</h2>
        {tg && !tg.botReady && (
          <p className="mt-2 text-muted">
            Telegram is not set up for this app yet. Whoever installed it needs to add the bot
            token.
          </p>
        )}
        {tg?.botReady && tg.chatTitle && (
          <>
            <p className="mt-2">
              Alerts go to <span className="font-bold">{tg.chatTitle}</span>.
            </p>
            {tg.lastError && (
              <Message tone="error">The last message did not send: {tg.lastError}</Message>
            )}
            {isAdmin && (
              <Button
                small
                variant="danger"
                className="mt-4"
                pendingLabel={pending === 'tg-off' && 'Disconnecting…'}
                onClick={() =>
                  run('tg-off', async () => {
                    await api('DELETE', '/api/alerts/telegram');
                    setNotice('Telegram group disconnected.');
                    await load();
                  })
                }
              >
                Disconnect group
              </Button>
            )}
          </>
        )}
        {tg?.botReady && !tg.chatTitle && !isAdmin && (
          <p className="mt-2 text-muted">An admin can connect the family Telegram group.</p>
        )}
        {tg?.botReady && !tg.chatTitle && isAdmin && (
          <>
            <ol className="mt-2 list-decimal space-y-1 pl-6">
              <li>Add the care chart bot to your family group in Telegram.</li>
              <li>Send any message in that group.</li>
              <li>Come back here and tap Find my group.</li>
            </ol>
            <Button
              className="mt-4"
              pendingLabel={pending === 'find' && 'Looking…'}
              onClick={() =>
                run('find', async () => {
                  setGroups(
                    await api<{ id: string; title: string }[]>(
                      'GET',
                      '/api/alerts/telegram/groups',
                    ),
                  );
                })
              }
            >
              Find my group
            </Button>
            {groups && groups.length === 0 && (
              <Message>
                No group found yet. Check the bot is in the group, send a message there, then try
                again.
              </Message>
            )}
            {groups && groups.length > 0 && (
              <ul className="mt-4 space-y-3" aria-label="Groups the bot can see">
                {groups.map((g) => (
                  <li key={g.id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 font-bold break-words">{g.title}</span>
                    <Button
                      small
                      aria-label={`Use ${g.title}`}
                      pendingLabel={pending === g.id && 'Connecting…'}
                      onClick={() =>
                        run(g.id, async () => {
                          const r = await api<{ ok: boolean; error: string | null }>(
                            'POST',
                            '/api/alerts/telegram',
                            { chatId: g.id, chatTitle: g.title },
                          );
                          setGroups(null);
                          if (r.ok) setNotice(`Connected. A test message went to ${g.title}.`);
                          await load();
                        })
                      }
                    >
                      Use this group
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <section className="mt-6">
        <h2 className="text-title font-bold">How alerts work</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-6">
          <li>At the dose time, everyone gets a reminder.</li>
          <li>If nobody marks it within 30 minutes, everyone is told it is overdue.</li>
          <li>Then every 15 minutes, for up to 2 hours.</li>
          <li>
            <span className="font-bold">Snooze 10 min</span> quiets it for everyone for 10 minutes.
          </li>
          <li>
            <span className="font-bold">End alarm</span> stops it on your phone only. The dose stays
            open for everyone else.
          </li>
          <li>Marking it Given or Skipped stops all alerts.</li>
        </ul>
      </section>
    </Screen>
  );
}

/** 007 FR-612: say plainly who would be told, and warn when nobody would. */
function Coverage({
  dad,
  coverage,
  isAdmin,
  pending,
  onTestAll,
}: {
  dad: string;
  coverage: AlertSettings['coverage'];
  isAdmin: boolean;
  pending: string | null;
  onTestAll: () => void;
}) {
  const { phones, people, telegram } = coverage;
  if (phones === 0 && !telegram)
    return (
      <Message tone="warning">
        <span className="font-bold">Nobody will be alerted when a dose is late.</span> Turn on
        alerts on at least one phone below, or ask an admin to connect the family Telegram group.
      </Message>
    );
  const parts = [
    phones > 0 &&
      `${phones} ${phones === 1 ? 'phone' : 'phones'} (${people} ${people === 1 ? 'person' : 'people'})`,
    telegram && 'the family Telegram group',
  ].filter(Boolean);
  return (
    <section className="mt-6 rounded-xl border-2 border-line bg-surface px-5 py-5">
      <h2 className="text-title font-bold">Who gets alerts</h2>
      <p className="mt-2">
        Alerts about {dad}'s doses go to {parts.join(' and ')}.
      </p>
      {isAdmin && (
        <Button
          small
          variant="ghost"
          className="mt-4"
          onClick={onTestAll}
          pendingLabel={pending === 'test-all' && 'Sending…'}
        >
          Send a test alert to everyone
        </Button>
      )}
    </section>
  );
}

function PhonePart({
  state,
  publicKey,
  pending,
  onOn,
  onTest,
  onOff,
}: {
  state: PushState;
  publicKey: string | null;
  pending: string | null;
  onOn: () => void;
  onTest: () => void;
  onOff: () => void;
}) {
  if (!publicKey)
    return (
      <p className="mt-2 text-muted">
        Phone alerts are not set up for this app yet. Whoever installed it needs to add the alert
        keys.
      </p>
    );
  switch (state) {
    case 'needs-home-screen':
      return (
        <>
          <p className="mt-2">On iPhone, alerts work only from the Home Screen app.</p>
          <ol className="mt-2 list-decimal space-y-1 pl-6">
            <li>Tap the Share button in Safari.</li>
            <li>Tap Add to Home Screen.</li>
            <li>Open seniorApp from your Home Screen and come back here.</li>
          </ol>
        </>
      );
    case 'unsupported':
      return (
        <p className="mt-2 text-muted">
          This browser cannot show alerts. Try Chrome on Android, or Safari on iPhone from the Home
          Screen.
        </p>
      );
    case 'blocked':
      return (
        <p className="mt-2">
          Alerts are blocked for this app in the phone's settings. Allow notifications for Care
          chart there, then come back.
        </p>
      );
    case 'off':
      return (
        <>
          <Message tone="warning">
            <span className="font-bold">Alerts are off on this phone.</span>
          </Message>
          <Button className="mt-4" onClick={onOn} pendingLabel={pending === 'on' && 'Turning on…'}>
            Turn on alerts
          </Button>
        </>
      );
    case 'on':
      return (
        <>
          <p className="mt-2 font-bold">Alerts are on for this phone.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button small onClick={onTest} pendingLabel={pending === 'test' && 'Sending…'}>
              Send a test alert
            </Button>
            <Button
              small
              variant="ghost"
              onClick={onOff}
              pendingLabel={pending === 'off' && 'Turning off…'}
            >
              Turn off
            </Button>
          </div>
        </>
      );
  }
}
