import { useCallback, useEffect, useState } from 'react';
import { bpLimitText } from '../../shared/measurements';
import { SUMMARY_HOURS, hourText } from '../../shared/summary';
import { Choice } from '../components/Choice';
import { formatHHMM, utcToLocal } from '../../shared/tz';
import type { AlertDevice, AlertSettings, BpLimit } from '../../shared/types';
import { shortDate } from '../format';
import { Field } from '../components/Field';
import { api, messageOf } from '../api';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { WarnIcon } from '../components/icons';
import { Heading, Loading, Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { confirmedState, pushState, turnOff, turnOn, type PushState } from '../push';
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
  // 006 FR-510 (IMP-185): disconnecting stops the whole family's Telegram alerts, so it asks.
  const [confirmOff, setConfirmOff] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, p] = await Promise.all([
        api<AlertSettings>('GET', '/api/alerts/settings'),
        // 007 FR-610, FR-613: a phone that says "on" must be on the server's list too.
        confirmedState({ again: true }),
      ]);
      setSettings(s);
      setPhone(p);
      setError(null); // IMP-336: a Try again that worked takes the message away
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
      <Loading show={!settings || !phone} error={error} onRetry={() => void load()} shape="card" />
      {notice && <Message tone="success">{notice}</Message>}
      {settings && (
        <Coverage
          dad={dad}
          zone={me.circle.timeZone}
          coverage={settings.coverage}
          botReady={settings.telegram.botReady}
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
          <p className="mt-2 text-muted">Telegram alerts are not set up for this app yet.</p>
        )}
        {tg?.botReady && tg.chatTitle && (
          <>
            <p className="mt-2">
              Alerts go to <span className="font-bold">{tg.chatTitle}</span>.
            </p>
            {tg.lastError && (
              <Message tone="error">The last message did not send: {tg.lastError}</Message>
            )}
            {settings && (
              <SummarySection
                dad={dad}
                hour={settings.summaryHour}
                isAdmin={isAdmin}
                onSaved={(hour) => {
                  setSettings({ ...settings, summaryHour: hour });
                  setNotice(
                    hour === null
                      ? 'The evening summary is off.'
                      : `The evening summary goes to ${tg.chatTitle} at ${hourText(hour)}.`,
                  );
                }}
              />
            )}
            {isAdmin && (
              <Button small variant="danger" className="mt-4" onClick={() => setConfirmOff(true)}>
                Disconnect group
              </Button>
            )}
            {confirmOff && (
              <Sheet title={`Disconnect ${tg.chatTitle}?`} onClose={() => setConfirmOff(false)}>
                <p className="mt-3">
                  The family's Telegram group will get no more alerts and no evening summary. Phones
                  with alerts on still get theirs. You can connect it again here.
                </p>
                <Button
                  variant="danger-solid"
                  className="mt-6"
                  pendingLabel={pending === 'tg-off' && 'Disconnecting…'}
                  onClick={() =>
                    // Closed either way: a failure is written on the page behind the sheet.
                    void run('tg-off', async () => {
                      await api('DELETE', '/api/alerts/telegram');
                      setNotice('Telegram group disconnected.');
                      await load();
                    }).then(() => setConfirmOff(false))
                  }
                >
                  Disconnect {tg.chatTitle}
                </Button>
                <Button
                  variant="ghost"
                  className="mt-3"
                  onClick={() => setConfirmOff(false)}
                  data-autofocus
                >
                  Cancel
                </Button>
              </Sheet>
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

      {settings && (
        <BpLimitSection
          dad={dad}
          limit={settings.bpLimit}
          isAdmin={isAdmin}
          onSaved={(limit) => {
            setSettings({ ...settings, bpLimit: limit });
            setNotice(
              limit.systolic === null && limit.diastolic === null
                ? 'Blood pressure alerts are off.'
                : `Everyone will be told about a reading of ${bpLimitText(limit)} or higher.`,
            );
          }}
        />
      )}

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

/** 007 FR-616 (IMP-244): when a phone was last sent an alert, or that it is not getting them. */
function deviceText(d: AlertDevice, zone: string): string {
  const last = d.lastSentAt && utcToLocal(d.lastSentAt, zone);
  const when = last ? `${shortDate(last.date)}, ${formatHHMM(last.hhmm)}` : null;
  if (d.notReceiving) return `Not receiving alerts.${when ? ` Last alert sent ${when}.` : ''}`;
  return when ? `Last alert sent ${when}` : 'No alert sent yet';
}

/** 007 FR-616 (IMP-161): who has alerts on, by name, and how each of their phones is doing. */
function WhoList({
  who,
  zone,
  telegram,
}: {
  who: AlertSettings['coverage']['who'];
  zone: string;
  telegram: boolean;
}) {
  return (
    <>
      <h3 className="mt-4 font-bold">Alerts on</h3>
      <ul className="mt-1 space-y-2">
        {who.map((p) => (
          <li key={p.name} className="break-words">
            {p.name}
            {p.devices.length > 1 && (
              <span className="text-muted"> · {p.devices.length} phones</span>
            )}
            {p.devices.map((d, i) => (
              <p
                key={i}
                className={
                  d.notReceiving
                    ? 'mt-1 flex items-start gap-1.5 rounded-lg bg-due-tint px-2 py-1 font-bold text-due-text'
                    : 'text-muted'
                }
              >
                {d.notReceiving && <WarnIcon />}
                <span>
                  {p.devices.length > 1 && `Phone ${i + 1}: `}
                  {deviceText(d, zone)}
                </span>
              </p>
            ))}
          </li>
        ))}
      </ul>
      {who.some((p) => p.devices.some((d) => d.notReceiving)) && (
        <p className="mt-2">
          On a phone that is not receiving alerts, open this page, turn alerts off, then on again.
        </p>
      )}
      <p className="mt-2 text-muted">
        Anyone not listed gets no alerts on their phone
        {telegram ? ', only in the Telegram group' : ''}.
      </p>
    </>
  );
}

/** 007 FR-612: say plainly who would be told, and warn when nobody would. */
function Coverage({
  dad,
  zone,
  coverage,
  botReady,
  isAdmin,
  pending,
  onTestAll,
}: {
  dad: string;
  zone: string;
  coverage: AlertSettings['coverage'];
  botReady: boolean;
  isAdmin: boolean;
  pending: string | null;
  onTestAll: () => void;
}) {
  const { phones, people, telegram } = coverage;
  if (phones === 0 && !telegram)
    return (
      <>
        <Message tone="warning">
          <span className="font-bold">Nobody will be alerted when a dose is late.</span> Turn on
          alerts on at least one phone below
          {/* 006 FR-511 (IMP-271): with no bot there is no group to connect. */}
          {botReady && ', or ask an admin to connect the family Telegram group'}.
        </Message>
        {coverage.who.length > 0 && (
          <section className="mt-4 rounded-xl border-2 border-line bg-surface px-5 pt-1 pb-5">
            <WhoList who={coverage.who} zone={zone} telegram={false} />
          </section>
        )}
      </>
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
      {coverage.who.length > 0 && <WhoList who={coverage.who} zone={zone} telegram={telegram} />}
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
          Alerts are blocked for this app in the phone's settings. Allow notifications for seniorApp
          there, then come back.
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

/**
 * 004 FR-340 (D-026, review finding 10): the family's own blood pressure alert limit. Off until an
 * admin sets it; the app suggests no number and says nothing about what a reading means.
 */
/** 006 FR-508 (D-030): the evening summary to the Telegram group; admins pick the hour or turn it off. */
function SummarySection({
  dad,
  hour,
  isAdmin,
  onSaved,
}: {
  dad: string;
  hour: number | null;
  isAdmin: boolean;
  onSaved: (hour: number | null) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = [
    ...SUMMARY_HOURS.map((h) => ({ value: String(h), label: hourText(h) })),
    { value: 'off', label: 'Off' },
  ];
  return (
    <div className="mt-5 border-t border-line pt-4">
      <h3 className="font-bold">Evening summary</h3>
      <p className="mt-1">
        {hour === null
          ? 'Off.'
          : `Every day at ${hourText(hour)} (${dad}'s time), one message to the group: doses given, skipped and not marked, and the day's readings.`}
      </p>
      {!isAdmin && <p className="mt-1 text-muted">An admin can change this.</p>}
      {isAdmin && (
        <Choice
          legend="Send it at"
          name="summary-hour"
          options={options}
          value={hour === null ? 'off' : String(hour)}
          error={error ?? undefined}
          onChange={async (v) => {
            if (pending) return;
            setPending(true);
            setError(null);
            try {
              const r = await api<{ summaryHour: number | null }>('POST', '/api/alerts/summary', {
                hour: v === 'off' ? null : Number(v),
              });
              onSaved(r.summaryHour);
            } catch (err) {
              setError(messageOf(err));
            } finally {
              setPending(false);
            }
          }}
        />
      )}
    </div>
  );
}

function BpLimitSection({
  dad,
  limit,
  isAdmin,
  onSaved,
}: {
  dad: string;
  limit: BpLimit;
  isAdmin: boolean;
  onSaved: (limit: BpLimit) => void;
}) {
  const on = limit.systolic !== null || limit.diastolic !== null;
  const [sys, setSys] = useState(limit.systolic?.toString() ?? '');
  const [dia, setDia] = useState(limit.diastolic?.toString() ?? '');
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = async (body: BpLimit, what: string) => {
    setPending(what);
    setError(null);
    try {
      onSaved(await api<BpLimit>('POST', '/api/alerts/bp-limit', body));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setPending(null);
    }
  };
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  return (
    <section className="mt-6" aria-labelledby="bp-limit-h">
      <h2 id="bp-limit-h" className="text-title font-bold">
        Blood pressure alert
      </h2>
      <p className="mt-2">
        {on
          ? `When ${dad}'s blood pressure is recorded at ${bpLimitText(limit)} or higher, everyone with alerts on is told: the reading, who recorded it and when.`
          : `Off. The family can choose a limit; a reading at or above it is then sent to everyone with alerts on.`}
      </p>
      {!isAdmin && <p className="mt-2 text-muted">An admin can change this.</p>}
      {isAdmin && (
        <form
          className="mt-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const body = { systolic: num(sys), diastolic: num(dia) };
            if (body.systolic === null && body.diastolic === null) {
              setError('Enter a top or bottom number, or tap Turn off.');
              return;
            }
            void save(body, 'save');
          }}
        >
          <div className="grid grid-cols-2 gap-x-3">
            <Field
              label="Top number"
              inputMode="numeric"
              value={sys}
              onChange={(e) => setSys(e.target.value.replace(/\D/g, '').slice(0, 3))}
            />
            <Field
              label="Bottom number"
              inputMode="numeric"
              value={dia}
              onChange={(e) => setDia(e.target.value.replace(/\D/g, '').slice(0, 3))}
            />
          </div>
          {error && <Message tone="error">{error}</Message>}
          <Button type="submit" className="mt-4" pendingLabel={pending === 'save' && 'Saving…'}>
            Save limit
          </Button>
          {on && (
            <Button
              variant="ghost"
              className="mt-3"
              pendingLabel={pending === 'off' && 'Turning off…'}
              onClick={() => {
                setSys('');
                setDia('');
                void save({ systolic: null, diastolic: null }, 'off');
              }}
            >
              Turn off
            </Button>
          )}
        </form>
      )}
    </section>
  );
}

const today = () => navigate('/', { replace: true });

/**
 * 007 FR-614 (review finding 6): right after joining, offer to turn alerts on for this phone, since
 * alerts are off until someone asks. Phones that cannot, or already have them, go straight to Today.
 */
export function Welcome() {
  useTitle('Alerts on this phone');
  const { me } = useSession();
  const dad = me.circle.recipientName;
  const [state, setState] = useState<{ phone: PushState; key: string | null } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void Promise.all([api<AlertSettings>('GET', '/api/alerts/settings'), pushState()])
      .then(([s, phone]) => {
        if (!s.push.publicKey || (phone !== 'off' && phone !== 'needs-home-screen')) today();
        else setState({ phone, key: s.push.publicKey });
      })
      .catch(today);
  }, []);

  const heading = (
    <Heading sub={`When one of ${dad}'s doses is late, this phone can ring so someone sees it.`}>
      Get alerts on this phone?
    </Heading>
  );
  // NFR-214: the heading stays up while the card skeleton loads.
  if (!state)
    return (
      <Screen>
        {heading}
        <Loading show shape="card" />
      </Screen>
    );
  return (
    <Screen>
      {heading}
      {state.phone === 'needs-home-screen' ? (
        <>
          <p className="mt-4">
            On an iPhone, first add this app to the Home Screen (Share, then Add to Home Screen).
            Open it from there and turn alerts on in Family, then Alerts.
          </p>
          <Button className="mt-6" onClick={today}>
            Go to Today
          </Button>
        </>
      ) : (
        <>
          {error && <Message tone="error">{error}</Message>}
          <Button
            className="mt-6"
            pendingLabel={pending && 'Turning on…'}
            onClick={() => {
              setPending(true);
              setError(null);
              turnOn(state.key!)
                .then((s) => {
                  if (s === 'on' || s === 'blocked') return today();
                  setPending(false);
                })
                .catch((err) => {
                  setPending(false);
                  setError(messageOf(err));
                });
            }}
          >
            Turn on alerts
          </Button>
          <Button variant="ghost" className="mt-3" onClick={today} disabled={pending}>
            Not now
          </Button>
          <p className="mt-4 text-muted">You can change this any time in Family, then Alerts.</p>
        </>
      )}
    </Screen>
  );
}
