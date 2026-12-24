// 019: Dad talks with a voice AI. Get help is always here and never needs the AI (FR-1930).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CompanionInfo, EndReason, ToPhone } from '../../shared/companion';
import { ApiFailure, api, messageOf } from '../api';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Heading, Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { EmergencyIcon, PhoneIcon, TalkIcon } from '../components/icons';
import { useLive } from '../live';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';
import { canTalk, talk, type Voice } from '../voice';

/** FR-1904: this phone was told who hears it. */
const TOLD_KEY = 'cc-companion-told';
const wasTold = () => {
  try {
    return localStorage.getItem(TOLD_KEY) === '1';
  } catch {
    return false;
  }
};
const remember = () => {
  try {
    localStorage.setItem(TOLD_KEY, '1');
  } catch {
    /* told again next time */
  }
};

const ENDED: Record<EndReason, string> = {
  tapped: 'Talk ended.',
  silent: 'It was quiet, so the talk ended.',
  limit: 'Talk ended after 30 minutes.',
  day: 'No more talk today.',
  off: 'Companion was turned off.',
  dropped: 'Connection lost.',
  failed: 'Cannot talk right now.',
  left: 'Talk ended.',
};

const micProblem = (err: unknown) => {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Turn on Microphone for this app in the phone’s settings.';
  if (name === 'NotFoundError') return 'No microphone was found.';
  return 'The microphone is busy. Try again.';
};

type Step = { at: 'idle'; note?: string } | { at: 'starting' } | { at: 'talking' };
type Help = 'ask' | 'sending' | null;

const tel = (n: string) => `tel:${n.replace(/[^0-9+]/g, '')}`;

export function Companion() {
  useTitle('Companion');
  const { me } = useSession();
  const { on, company } = me.circle.companion;
  const [step, setStep] = useState<Step>({ at: 'idle' });
  const [said, setSaid] = useState('');
  const [thinking, setThinking] = useState(false);
  const [chart, setChart] = useState<string[]>([]);
  const [danger, setDanger] = useState(0);
  const [help, setHelp] = useState<Help>(null);
  const [sent, setSent] = useState<{ reached: boolean } | null>(null);
  const [helpError, setHelpError] = useState<string | null>(null);
  const [info, setInfo] = useState<CompanionInfo | null>(null);
  const voice = useRef<Voice | null>(null);
  const open = useRef(true);
  const told = useRef(wasTold());

  const load = useCallback(() => {
    api<CompanionInfo>('GET', '/api/companion')
      .then((i) => open.current && setInfo(i))
      .catch(() => {});
  }, []);
  useEffect(load, [load]);
  useLive(load); // FR-1934: someone tapped "I'm on it"

  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      voice.current?.end();
      voice.current = null;
    };
  }, []);

  const fresh = useRef(true); // the next words start a new answer
  const heard = (m: ToPhone) => {
    if (m.t === 'ready') setStep({ at: 'talking' });
    else if (m.t === 'say') {
      setThinking(false);
      const clear = fresh.current;
      fresh.current = false;
      setSaid((s) => (clear ? m.text : s + m.text));
    } else if (m.t === 'turn' || m.t === 'interrupted') fresh.current = true;
    else if (m.t === 'thinking') {
      setThinking(true);
      setChart([]);
    } else if (m.t === 'chart') setChart(m.lines);
    else if (m.t === 'danger') setDanger(Date.now() + m.seconds * 1000);
    else if (m.t === 'safe') setDanger(0);
    else if (m.t === 'alarm') {
      setDanger(0);
      setSent({ reached: m.reached });
      load();
    } else if (m.t === 'answered') load();
  };

  async function start() {
    if (!navigator.onLine)
      return setStep({
        at: 'idle',
        note: 'No internet.',
      });
    setSaid('');
    setChart([]);
    setThinking(false);
    fresh.current = true;
    setStep({ at: 'starting' });
    try {
      const v = await talk(!told.current, heard, (why) => {
        voice.current = null;
        if (!open.current) return;
        setDanger(0);
        setStep({ at: 'idle', note: ENDED[why] });
        // A refused start says why only to an ordinary request.
        if (why === 'failed')
          api('GET', '/api/companion/talk').catch((err: unknown) => {
            if (open.current && err instanceof ApiFailure && /^companion_/.test(err.code))
              setStep({ at: 'idle', note: err.message });
          });
      });
      if (!open.current) return v.end();
      voice.current = v;
      told.current = true;
      remember();
    } catch (err) {
      if (open.current) setStep({ at: 'idle', note: micProblem(err) });
    }
  }

  async function sendHelp() {
    setHelp('sending');
    setHelpError(null);
    try {
      setSent(await api<{ reached: boolean }>('POST', '/api/companion/help', { reason: '' }));
      setDanger(0);
      load();
    } catch (err) {
      setHelpError(messageOf(err));
    }
    if (open.current) setHelp(null);
  }

  if (!on || !company)
    return (
      <Screen tabs="today">
        <Heading>Companion</Heading>
        <Message>Companion is off.</Message>
        <Button className="mt-4" variant="ghost" onClick={() => navigate('/')}>
          Back to Today
        </Button>
      </Screen>
    );

  const alarm = info?.alarm ?? null;
  const talking = step.at === 'talking';
  return (
    <Screen tabs="today">
      <Heading sub={talking ? undefined : `An AI, not a doctor. ${company} hears it.`}>
        Companion
      </Heading>

      {/* FR-1934: only what is true. */}
      {(sent || alarm) && (
        <Message
          tone={
            alarm?.answeredBy ? 'success' : (sent?.reached ?? alarm?.reached) ? 'info' : 'error'
          }
          reveal
        >
          <p className="font-bold">
            {alarm?.answeredBy
              ? `${alarm.answeredBy} is on it.`
              : (sent?.reached ?? alarm?.reached)
                ? 'Your family was told.'
                : 'Could not reach your family. Please call.'}
          </p>
        </Message>
      )}
      {helpError && <Message tone="error">{helpError} Please call.</Message>}

      {step.at === 'idle' && (
        <>
          {step.note && <Message>{step.note}</Message>}
          {canTalk() ? (
            <Button className="mt-6 min-h-[120px] text-title" onClick={() => void start()}>
              <TalkIcon />
              {step.note ? 'Talk again' : 'Talk'}
            </Button>
          ) : (
            <Message tone="warning">This phone cannot do this.</Message>
          )}
        </>
      )}

      {step.at === 'starting' && (
        <>
          <p className="mt-6 text-title font-bold" role="status">
            Connecting…
          </p>
          <p className="mt-2">Tap Allow if asked.</p>
        </>
      )}

      {talking && (
        <>
          <Now voice={voice} thinking={thinking} />
          {/* FR-1910: what it says, large. */}
          <p
            dir="auto"
            className="mt-4 min-h-32 rounded-xl border-2 border-line bg-surface px-4 py-3 text-title break-words whitespace-pre-line"
          >
            {said || '…'}
          </p>
          {/* FR-1924: the chart's own words, in case a number is misheard or misspoken. */}
          {chart.length > 0 && (
            <section className="mt-4" aria-labelledby="chart-h">
              <h2 id="chart-h" className="font-bold">
                From the chart
              </h2>
              <ul className="mt-1 border-t border-line">
                {chart.map((l, i) => (
                  <li key={i} dir="auto" className="border-b border-line py-2 break-words">
                    {l}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Button
            variant="ghost"
            className="mt-4 min-h-[88px]"
            onClick={() => voice.current?.end()}
          >
            End the talk
          </Button>
        </>
      )}

      <Button
        variant="danger-solid"
        className="mt-6 min-h-[88px] text-title"
        onClick={() => setHelp('ask')}
      >
        <EmergencyIcon />
        Get help
      </Button>
      <Calls info={info} />
      {!talking && step.at !== 'starting' && (
        <Button variant="ghost" className="mt-6" onClick={() => navigate('/')}>
          Back to Today
        </Button>
      )}

      {danger > 0 && !help && (
        <DangerSheet
          until={danger}
          number={info?.number ?? null}
          onHelp={() => void sendHelp()}
          onHide={() => setDanger(0)}
          onOk={() => {
            setDanger(0);
            voice.current?.tell({ t: 'ok' });
          }}
        />
      )}
      {help && (
        <Sheet title="Tell your family you need help?" onClose={() => setHelp(null)}>
          <Button
            variant="danger-solid"
            className="mt-6 min-h-[88px]"
            pendingLabel={help === 'sending' && 'Telling them…'}
            onClick={() => void sendHelp()}
          >
            Yes, tell them
          </Button>
          <Calls info={info} />
          <Button variant="ghost" className="mt-4" onClick={() => setHelp(null)}>
            No
          </Button>
        </Sheet>
      )}
    </Screen>
  );
}

/** FR-1910: what is happening, in words, with a bar that moves with his voice. */
function Now({ voice, thinking }: { voice: React.RefObject<Voice | null>; thinking: boolean }) {
  const [word, setWord] = useState('Listening');
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = window.setInterval(() => {
      const v = voice.current;
      const speaking = v?.speaking() ?? false;
      setWord(speaking ? 'Speaking' : thinking ? 'Thinking…' : 'Listening');
      if (bar.current)
        bar.current.style.width = `${speaking ? 0 : Math.round((v?.level() ?? 0) * 100)}%`;
    }, 120);
    return () => window.clearInterval(t);
  }, [voice, thinking]);
  return (
    <div className="mt-4">
      <p className="text-heading font-extrabold" role="status">
        {word}
      </p>
      <div aria-hidden="true" className="mt-2 h-4 overflow-hidden rounded bg-line">
        <div ref={bar} className="h-full bg-accent" style={{ width: 0 }} />
      </div>
    </div>
  );
}

/** FR-1930, FR-1932: numbers to call, the emergency one first. */
function Calls({ info }: { info: CompanionInfo | null }) {
  if (!info) return null;
  const list = [
    ...(info.number ? [{ name: 'emergency', role: '', phone: info.number }] : []),
    ...info.contacts.slice(0, 2),
  ];
  return (
    <ul className="mt-4 flex flex-col gap-3">
      {list.map((c, i) => (
        <li key={i}>
          <a
            href={tel(c.phone)}
            className="flex min-h-[60px] w-full flex-wrap items-center justify-center gap-x-2.5 rounded-xl border-2 border-accent-text px-4 py-2 text-button font-bold text-accent-text"
          >
            <PhoneIcon />
            <span className="break-words">Call {c.name}</span>
            <span className="tabular-nums">{c.phone}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** §5: words that may mean danger. No answer counts as yes; the server counts, this only shows it. */
function DangerSheet({
  until,
  number,
  onHelp,
  onHide,
  onOk,
}: {
  until: number;
  number: string | null;
  onHelp: () => void;
  /** Closed without an answer (Back, Escape): the server still counts. */
  onHide: () => void;
  onOk: () => void;
}) {
  const [left, setLeft] = useState(() => Math.ceil((until - Date.now()) / 1000));
  useEffect(() => {
    const t = window.setInterval(
      () => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))),
      250,
    );
    return () => window.clearInterval(t);
  }, [until]);
  return (
    <Sheet title="Do you need help?" onClose={onHide}>
      <p className="mt-3">Telling your family in {left} seconds.</p>
      <Button variant="danger-solid" className="mt-6 min-h-[88px]" onClick={onHelp}>
        Yes, tell my family
      </Button>
      {number && (
        <a
          href={tel(number)}
          className="mt-4 flex min-h-[60px] items-center justify-center gap-2.5 rounded-xl border-2 border-over-text px-4 text-button font-bold text-over-text"
        >
          <PhoneIcon />
          Call {number}
        </a>
      )}
      <Button variant="ghost" className="mt-4 min-h-[88px]" onClick={onOk}>
        No, I am OK
      </Button>
    </Sheet>
  );
}
