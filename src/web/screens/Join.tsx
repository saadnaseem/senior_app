import { useEffect, useState, type FormEvent } from 'react';
import { MEMBER_NAME_MAX, nameProblem, validateName } from '../../shared/names';
import type { MemberSummary, PinOk } from '../../shared/types';
import { ApiFailure, api, messageOf } from '../api';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Message } from '../components/Message';
import { PinInput } from '../components/PinInput';
import { useFocusFirstError } from '../focus';
import { Heading, Loading, Screen } from '../components/Screen';
import { ChevronIcon } from '../components/icons';
import { clockTime } from '../format';
import { navigate, useTitle } from '../router';
import { NoAccess } from './NoAccess';

type Step =
  | { kind: 'loading' }
  | { kind: 'invalid' }
  | { kind: 'pin'; recipientName: string }
  | { kind: 'name'; recipientName: string; members: MemberSummary[]; joinTicket: string };

/** FR-005 – FR-010: invite link → PIN → pick or add your name. */
export function Join({ token, onJoined }: { token: string; onJoined: () => Promise<void> }) {
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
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
  }, [token]);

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
  return (
    <NameStep
      token={token}
      members={step.members}
      joinTicket={step.joinTicket}
      onExpired={(message) => {
        setNotice(message);
        setStep({ kind: 'pin', recipientName: step.recipientName });
      }}
      onJoined={async () => {
        await onJoined();
        // 007 FR-614: offer alerts on this phone before Today.
        navigate('/welcome', { replace: true });
      }}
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
        setError(`Too many tries. Try again at ${clockTime(retryAt)}.`);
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
    </Screen>
  );
}

function NameStep({
  token,
  members,
  joinTicket,
  onExpired,
  onJoined,
}: {
  token: string;
  members: MemberSummary[];
  joinTicket: string;
  onExpired: (message: string) => void;
  onJoined: () => Promise<void>;
}) {
  useTitle('Who are you?');
  const [newName, setNewName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [taken, setTaken] = useState<{ id: string; name: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const { ref, focusError } = useFocusFirstError();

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
    if (existing) return setTaken(existing);
    void join({ newName: v.name }, 'new');
  }

  return (
    <Screen>
      <Heading sub="Tap your name. Your name is shown on everything you log.">Who are you?</Heading>
      <ul className="mt-2">
        {members.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              disabled={pending !== null}
              onClick={() => void join({ memberId: m.id }, m.id)}
              className="mt-3 flex min-h-[68px] w-full items-center justify-between rounded-xl border-2 border-ink bg-surface px-5 text-left text-title font-bold disabled:opacity-50"
            >
              <span className="min-w-0 break-words">
                {pending === m.id ? 'Signing in…' : m.name}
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
            <Button
              small
              variant="ghost"
              className="mt-3"
              onClick={() => void join({ memberId: taken.id }, taken.id)}
            >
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
        {state === 'invalid'
          ? "This invite link isn't valid or has expired. Ask the family admin for a new one."
          : 'This phone is already in the care circle.'}
      </p>
      <p className="mt-2 text-muted">This phone is still signed in.</p>
      <Button className="mt-6" onClick={() => navigate('/', { replace: true })}>
        Go to Today
      </Button>
    </Screen>
  );
}
