import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MEMBER_NAME_MAX, nameProblem, validateName } from '../../shared/names';
import type { JoinMember, PinOk } from '../../shared/types';
import { ApiFailure, api, messageOf } from '../api';
import { AdminGoogle } from '../components/AdminGoogle';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Message } from '../components/Message';
import { PinInput } from '../components/PinInput';
import { PrivacyLink } from '../components/PrivacyLink';
import { useFocusFirstError } from '../focus';
import { Heading, Loading, Screen } from '../components/Screen';
import { ChevronIcon } from '../components/icons';
import { BAD_LINK_TEXT, lockedText } from '../format';
import { navigate, useTitle } from '../router';
import { NoAccess } from './NoAccess';

type Named = {
  recipientName: string;
  members: JoinMember[];
  joinTicket: string;
  googleInstead?: boolean;
};

type Step =
  | { kind: 'loading' }
  | { kind: 'invalid' }
  | { kind: 'pin'; recipientName: string }
  | ({ kind: 'name' } & Named)
  | ({ kind: 'claim'; member: JoinMember } & Named)
  | ({ kind: 'waiting' } & Waiting);

/** 001 FR-058: a request this phone is waiting on, kept so reopening the link picks it up. */
interface Waiting {
  token: string;
  requestId: string;
  memberName: string;
  adminNames: string[];
}
const WAITING_KEY = 'cc_join_request';

function storedWaiting(token: string): Waiting | null {
  try {
    const w = JSON.parse(localStorage.getItem(WAITING_KEY) ?? 'null') as Waiting | null;
    return w && w.token === token && typeof w.requestId === 'string' ? w : null;
  } catch {
    return null;
  }
}
const forgetWaiting = () => {
  try {
    localStorage.removeItem(WAITING_KEY);
  } catch {
    /* private mode: nothing was kept */
  }
};

/** FR-005 – FR-010, FR-057 – FR-060: invite link → PIN → pick or add your name. */
export function Join({ token, onJoined }: { token: string; onJoined: () => Promise<void> }) {
  const [step, setStep] = useState<Step>(() => {
    const w = storedWaiting(token);
    return w ? { kind: 'waiting', ...w } : { kind: 'loading' };
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const joined = async () => {
    forgetWaiting();
    await onJoined();
    // 007 FR-614: offer alerts on this phone before Today.
    navigate('/welcome', { replace: true });
  };
  const restart = (message: string | null) => {
    forgetWaiting();
    setNotice(message);
    setStep({ kind: 'loading' });
    setAttempt((n) => n + 1);
  };

  useEffect(() => {
    if (storedWaiting(token)) return;
    api<{ recipientName: string }>('POST', '/api/invite/lookup', { token })
      .then((r) => setStep({ kind: 'pin', recipientName: r.recipientName }))
      .catch((err) => {
        if (err instanceof ApiFailure && err.code === 'invite_invalid')
          setStep({ kind: 'invalid' });
        else {
          setNotice(messageOf(err));
          setStep({ kind: 'pin', recipientName: '' });
        }
      });
  }, [token, attempt]);

  if (step.kind === 'loading')
    return (
      <Screen>
        <Loading show />
      </Screen>
    );
  if (step.kind === 'invalid') return <NoAccess linkInvalid />;
  if (step.kind === 'pin')
    return (
      <PinStep
        token={token}
        recipientName={step.recipientName}
        notice={notice}
        onOk={(r) => {
          setNotice(null);
          setStep({ kind: 'name', ...r });
        }}
      />
    );
  if (step.kind === 'waiting')
    return <WaitingStep waiting={step} onJoined={joined} onRestart={restart} />;
  const expired = (message: string) => {
    setNotice(message);
    setStep({ kind: 'pin', recipientName: step.recipientName });
  };
  const named: Named = {
    recipientName: step.recipientName,
    members: step.members,
    joinTicket: step.joinTicket,
    googleInstead: step.googleInstead,
  };
  if (step.kind === 'claim')
    return (
      <ClaimStep
        token={token}
        member={step.member}
        joinTicket={step.joinTicket}
        googleInstead={step.googleInstead}
        onBack={() => setStep({ kind: 'name', ...named })}
        onExpired={expired}
        onJoined={joined}
        onWaiting={(w) => {
          try {
            localStorage.setItem(WAITING_KEY, JSON.stringify(w));
          } catch {
            /* private mode: the request still works while this screen is open */
          }
          setStep({ kind: 'waiting', ...w });
        }}
      />
    );
  return (
    <NameStep
      token={token}
      members={step.members}
      joinTicket={step.joinTicket}
      onExpired={expired}
      onClaim={(member) => setStep({ kind: 'claim', member, ...named })}
      onJoined={joined}
    />
  );
}

function PinStep({
  token,
  recipientName,
  notice,
  onOk,
}: {
  token: string;
  recipientName: string;
  notice: string | null;
  onOk: (r: PinOk) => void;
}) {
  useTitle('Enter the PIN');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(notice);
  const [lockedUntil, setLockedUntil] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { ref, focusError } = useFocusFirstError();

  useEffect(() => {
    if (!lockedUntil) return;
    const ms = Date.parse(lockedUntil) - Date.now();
    const t = setTimeout(
      () => {
        setLockedUntil(null);
        setError(null);
      },
      Math.max(0, ms),
    );
    return () => clearTimeout(t);
  }, [lockedUntil]);

  async function check(value: string) {
    if (pending || lockedUntil) return;
    if (value.length !== 6) {
      setError('The PIN is 6 digits.');
      focusError(); // 003 FR-250
      return;
    }
    // 001 FR-027: a new try clears the old message, so the server's answer is always the one shown.
    setError(null);
    setPending(true);
    try {
      onOk(await api<PinOk>('POST', '/api/invite/pin', { token, pin: value }));
    } catch (err) {
      setPin('');
      if (err instanceof ApiFailure && err.code === 'pin_locked') {
        const retryAt = String(err.data.retryAt ?? '');
        setLockedUntil(retryAt);
        setError(lockedText(retryAt));
      } else {
        setError(messageOf(err));
        focusError();
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Screen>
      <p className="text-muted">Care circle for</p>
      <h1 className="text-heading font-extrabold tracking-tight">
        {recipientName || 'the family'}
      </h1>
      <form
        ref={ref}
        onSubmit={(e) => {
          e.preventDefault();
          void check(pin);
        }}
        noValidate
        className="mt-6"
      >
        <PinInput
          label="Enter the family PIN"
          value={pin}
          onChange={(v) => {
            setPin(v);
            if (!lockedUntil) setError(null);
          }}
          disabled={Boolean(lockedUntil)}
          describedBy={error ? 'pin-error' : undefined}
          invalid={Boolean(error) && !lockedUntil}
          autoFocus
        />
        {error && (
          <Message tone="error" id="pin-error">
            {error}
          </Message>
        )}
        <Button
          type="submit"
          className="mt-4"
          disabled={Boolean(lockedUntil)}
          pendingLabel={pending && 'Checking…'}
        >
          Continue
        </Button>
      </form>
      <p className="mt-6 text-muted">Don&apos;t know the PIN? Ask whoever sent you this link.</p>
      <AdminGoogle />
      <PrivacyLink />
    </Screen>
  );
}

function NameStep({
  token,
  members,
  joinTicket,
  onExpired,
  onClaim,
  onJoined,
}: {
  token: string;
  members: JoinMember[];
  joinTicket: string;
  onExpired: (message: string) => void;
  onClaim: (member: JoinMember) => void;
  onJoined: () => Promise<void>;
}) {
  useTitle('Who are you?');
  // FR-057: names this phone has used come first.
  const listed = [...members].sort((a, b) => Number(b.onThisPhone) - Number(a.onThisPhone));
  const [newName, setNewName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [taken, setTaken] = useState<{ id: string; name: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const { ref, focusError } = useFocusFirstError();

  /** FR-057: an existing name on a phone it has not used goes to "ask an admin" first. */
  function pick(id: string) {
    const m = members.find((x) => x.id === id);
    if (m && !m.onThisPhone) return onClaim(m);
    void join({ memberId: id }, id);
  }

  async function join(who: { memberId: string } | { newName: string }, label: string) {
    setPending(label);
    setFailure(null);
    try {
      await api('POST', '/api/invite/join', { token, joinTicket, ...who });
      await onJoined();
    } catch (err) {
      setPending(null);
      if (!(err instanceof ApiFailure)) return setFailure(messageOf(err));
      if (err.code === 'ticket_expired') return onExpired(err.message);
      const m = 'memberId' in who && members.find((x) => x.id === who.memberId);
      if (err.code === 'phone_not_known' && m) return onClaim({ ...m, onThisPhone: false });
      if (err.code === 'name_taken' && typeof err.data.existingMemberId === 'string') {
        setTaken({ id: err.data.existingMemberId, name: String(err.data.existingName ?? '') });
        return;
      }
      setFailure(err.message);
    }
  }

  function addNew(e: FormEvent) {
    e.preventDefault();
    setTaken(null);
    const v = validateName(newName);
    if (!v.ok) return (setNameError(nameProblem(v.reason)), focusError());
    setNameError(null);
    const existing = members.find(
      (m) => m.name.toLocaleLowerCase('en') === v.name.toLocaleLowerCase('en'),
    );
    if (existing) return setTaken({ id: existing.id, name: existing.name });
    void join({ newName: v.name }, 'new');
  }

  return (
    <Screen>
      <Heading sub="Tap your name. Your name is shown on everything you log.">Who are you?</Heading>
      <ul className="mt-2">
        {listed.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              disabled={pending !== null}
              onClick={() => pick(m.id)}
              className="mt-3 flex min-h-[68px] w-full items-center justify-between rounded-xl border-2 border-ink bg-surface px-5 py-2 text-left text-title font-bold disabled:opacity-50"
            >
              <span className="min-w-0 break-words">
                {pending === m.id ? 'Signing in…' : m.name}
                {m.onThisPhone && pending !== m.id && (
                  <span className="block text-body font-normal text-muted">On this phone</span>
                )}
              </span>
              <ChevronIcon />
            </button>
          </li>
        ))}
      </ul>

      <form ref={ref} onSubmit={addNew} noValidate className="mt-8">
        <h2 className="text-title font-bold">I&apos;m new</h2>
        <Field
          label="Your name"
          value={newName}
          onChange={(e) => {
            setNewName(e.target.value);
            setTaken(null);
          }}
          autoComplete="given-name"
          limit={MEMBER_NAME_MAX}
          error={nameError}
        />
        {taken && (
          <Message tone="error">
            <p>Someone is already called that. Is that you?</p>
            <Button small variant="ghost" className="mt-3" onClick={() => pick(taken.id)}>
              Yes, I&apos;m {taken.name}
            </Button>
          </Message>
        )}
        {failure && <Message tone="error">{failure}</Message>}
        <Button
          type="submit"
          variant="ghost"
          className="mt-4"
          disabled={pending !== null && pending !== 'new'}
          pendingLabel={pending === 'new' && 'Joining…'}
        >
          Join as a new member
        </Button>
      </form>
    </Screen>
  );
}

/** "Omar", "Omar or Ayesha", "Omar, Ayesha or Bilal". */
export function orList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? 'an admin';
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

/** FR-057, FR-060: this phone has not been used by that person, so an admin lets it in. */
function ClaimStep({
  token,
  member,
  joinTicket,
  googleInstead,
  onBack,
  onExpired,
  onJoined,
  onWaiting,
}: {
  token: string;
  member: JoinMember;
  joinTicket: string;
  /** 018 FR-1840: the setup code no longer lets an admin back in; Google does. */
  googleInstead?: boolean;
  onBack: () => void;
  onExpired: (message: string) => void;
  onJoined: () => Promise<void>;
  onWaiting: (w: Waiting) => void;
}) {
  useTitle(`Is this ${member.name}'s phone?`);
  const [pending, setPending] = useState<'ask' | 'code' | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [owner, setOwner] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const { ref, focusError } = useFocusFirstError();

  async function ask() {
    setPending('ask');
    setFailure(null);
    try {
      const r = await api<{ requestId: string; memberName: string; adminNames: string[] }>(
        'POST',
        '/api/invite/request',
        { token, joinTicket, memberId: member.id },
      );
      onWaiting({ token, ...r });
    } catch (err) {
      setPending(null);
      if (err instanceof ApiFailure && err.code === 'ticket_expired') return onExpired(err.message);
      setFailure(messageOf(err));
    }
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault();
    if (!code.trim()) return (setCodeError('Enter the setup code.'), focusError());
    setCodeError(null);
    setPending('code');
    try {
      await api('POST', '/api/invite/owner', {
        token,
        joinTicket,
        memberId: member.id,
        setupCode: code,
      });
      await onJoined();
    } catch (err) {
      setPending(null);
      if (err instanceof ApiFailure && err.code === 'ticket_expired') return onExpired(err.message);
      setCodeError(
        err instanceof ApiFailure && err.code === 'pin_locked'
          ? lockedText(String(err.data.retryAt ?? ''))
          : messageOf(err),
      );
      focusError();
    }
  }

  return (
    <Screen>
      <Heading sub={`${member.name}'s name hasn't been used on this phone before.`}>
        Is this {member.name}&apos;s phone?
      </Heading>
      <p className="mt-2">
        So that everything logged shows who really did it, an admin needs to let this phone in as{' '}
        {member.name}. It takes them one tap.
      </p>
      {failure && <Message tone="error">{failure}</Message>}
      <Button
        className="mt-6"
        disabled={pending === 'code'}
        pendingLabel={pending === 'ask' && 'Asking…'}
        onClick={() => void ask()}
      >
        Ask an admin to let me in
      </Button>
      <Button variant="ghost" className="mt-3" disabled={pending !== null} onClick={onBack}>
        I&apos;m not {member.name}: go back
      </Button>
      {member.isAdmin && googleInstead && <AdminGoogle />}
      {member.isAdmin &&
        !googleInstead &&
        (owner ? (
          <form ref={ref} onSubmit={(e) => void submitCode(e)} noValidate className="mt-8">
            <Field
              label="Setup code"
              hint="The code used when the care circle was first set up."
              type="password"
              autoComplete="off"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setCodeError(null);
              }}
              error={codeError}
              autoFocus
            />
            <Button
              type="submit"
              variant="ghost"
              className="mt-4"
              disabled={pending === 'ask'}
              pendingLabel={pending === 'code' && 'Checking…'}
            >
              Sign in with the setup code
            </Button>
          </form>
        ) : (
          <Button variant="ghost" className="mt-8" onClick={() => setOwner(true)}>
            I&apos;m the owner: use the setup code
          </Button>
        ))}
    </Screen>
  );
}

/** FR-058, FR-059: wait for an admin. Checks every 5 seconds while the screen is open. */
function WaitingStep({
  waiting,
  onJoined,
  onRestart,
}: {
  waiting: Waiting;
  onJoined: () => Promise<void>;
  onRestart: (message: string | null) => void;
}) {
  useTitle('Waiting for an admin');
  const [declined, setDeclined] = useState(false);
  const [trouble, setTrouble] = useState(false);
  const { token, requestId, memberName, adminNames } = waiting;
  // The parent makes new callbacks on each draw; the checking loop keeps running across them.
  const done = useRef({ onJoined, onRestart });
  done.current = { onJoined, onRestart };

  useEffect(() => {
    if (declined) return;
    let stop = false;
    let busy = false;
    const check = async () => {
      if (stop || busy || document.visibilityState === 'hidden') return;
      busy = true;
      try {
        const r = await api<{ state?: 'waiting' | 'declined'; memberId?: string }>(
          'POST',
          '/api/invite/request/check',
          { token, requestId },
        );
        setTrouble(false);
        if (stop) return;
        if (r.memberId) {
          stop = true;
          await done.current.onJoined();
        } else if (r.state === 'declined') {
          stop = true;
          forgetWaiting();
          setDeclined(true);
        }
      } catch (err) {
        if (
          err instanceof ApiFailure &&
          (err.code === 'request_gone' || err.code === 'invite_invalid')
        ) {
          stop = true;
          done.current.onRestart(err.message);
        } else setTrouble(true);
      } finally {
        busy = false;
      }
    };
    void check();
    const t = setInterval(() => void check(), 5_000);
    const onVisible = () => void check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stop = true;
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token, requestId, declined]);

  if (declined)
    return (
      <Screen>
        <Heading>An admin said no</Heading>
        <p className="mt-2">
          This phone was not let in as {memberName}. If that is a mistake, ask them again. Or join
          as a new member.
        </p>
        <Button className="mt-6" onClick={() => onRestart(null)}>
          Start again
        </Button>
      </Screen>
    );
  return (
    <Screen>
      <Heading>Waiting for an admin</Heading>
      <p className="mt-2" aria-live="polite">
        Ask {orList(adminNames)} to open Family on their phone and tap <b>Let in</b> for{' '}
        {memberName}.
      </p>
      <p className="mt-2 text-muted">This screen moves on by itself once they do.</p>
      {trouble && <Message tone="error">No connection. Still trying…</Message>}
      <Button variant="ghost" className="mt-6" onClick={() => onRestart(null)}>
        Cancel and start again
      </Button>
    </Screen>
  );
}

/**
 * 001 FR-055 (improvements IMP-080): a signed-in phone opening an invite link. A good link opens
 * Today; a bad or replaced one says so, so nobody wonders whether they joined. Nothing signs out.
 */
export function SignedInLink({ token }: { token: string }) {
  const [state, setState] = useState<'checking' | 'invalid' | 'unknown'>('checking');
  useTitle(state === 'invalid' ? 'Link no longer works' : 'Opening…');
  useEffect(() => {
    api('POST', '/api/invite/lookup', { token })
      .then(() => navigate('/', { replace: true }))
      .catch((err) =>
        setState(
          err instanceof ApiFailure && err.code === 'invite_invalid' ? 'invalid' : 'unknown',
        ),
      );
  }, [token]);
  if (state === 'checking')
    return (
      <Screen>
        <Loading show />
      </Screen>
    );
  return (
    <Screen>
      <h1 className="text-heading font-extrabold tracking-tight">
        {state === 'invalid' ? 'This link no longer works' : 'The link could not be checked'}
      </h1>
      <p className="mt-2">
        {state === 'invalid' ? BAD_LINK_TEXT : 'This phone is already in the care circle.'}
      </p>
      <p className="mt-2 text-muted">This phone is still signed in.</p>
      <Button className="mt-6" onClick={() => navigate('/', { replace: true })}>
        Go to Today
      </Button>
    </Screen>
  );
}
