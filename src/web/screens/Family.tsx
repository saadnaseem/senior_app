import { useCallback, useEffect, useState } from 'react';
import { isEmergencyNumber } from '../../shared/companion';
import {
  QUICK_VOLUMES,
  URINE,
  formatNumber,
  typedNumber,
  urineAmountsText,
  urineProblem,
} from '../../shared/measurements';
import { PIN_RE } from '../../shared/pin';
import { MEMBER_NAME_MAX, nameProblem, validateName } from '../../shared/names';
import type { JoinRequest, Member } from '../../shared/types';
import { api, ApiFailure, messageOf, shown } from '../api';
import { useShown } from '../perf';
import { Button } from '../components/Button';
import { Choice } from '../components/Choice';
import { Field } from '../components/Field';
import { Message } from '../components/Message';
import { PinInput } from '../components/PinInput';
import { Heading, Loading, Screen, Updating } from '../components/Screen';
import { NEW_PIN_EFFECT, setFamilyPin } from '../pin';
import { currentEndpoint, turnOff } from '../push';
import { Sheet } from '../components/Sheet';
import { CheckIcon, HelpIcon, PlusIcon } from '../components/icons';
import { useFocusFirstError } from '../focus';
import {
  KEYS,
  TEXT_SIZES,
  THEMES,
  applyPrefs,
  parseTextSize,
  parseTheme,
  readPref,
  writePref,
  type TextSize,
  type Theme,
} from '../prefs';
import { ago, clockTime, lastActive } from '../format';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';
import { GoogleAccount, GoogleNotice } from './Google';

type Open =
  | { kind: 'manage'; member: Member; remove?: boolean }
  | { kind: 'rename' }
  | { kind: 'letIn'; request: JoinRequest }
  | null;

/** FR-013 – FR-016, FR-019. */
export function Family() {
  useTitle('Family');
  const { me, refresh, signOut } = useSession();
  // FR-222: draw the last answer at once, then refresh.
  // NFR-211: also an out-of-date copy, marked "Updating…" until the fresh one lands.
  const [members, setMembers] = useState<Member[] | null>(
    () => shown<Member[]>('/api/members')?.data ?? null,
  );
  const [updating, setUpdating] = useState(() => !!shown('/api/members')?.stale);
  useShown('family', !!members); // NFR-213
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [confirmOut, setConfirmOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [outError, setOutError] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const load = useCallback(async () => {
    try {
      setMembers(await api<Member[]>('GET', '/api/members'));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setUpdating(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const isAdmin = me.member.isAdmin;
  const count = members?.length ?? 0;
  const requests = useRequests(isAdmin);

  return (
    <Screen tabs="family">
      <Heading
        sub={
          members
            ? `${count} ${count === 1 ? 'person can' : 'people can'} see and log ${me.circle.recipientName}'s care.`
            : undefined
        }
      >
        Family
      </Heading>
      <Updating show={updating} />
      <Button className="mt-4" onClick={() => navigate('/invite')}>
        <PlusIcon />
        Invite someone
      </Button>
      <Button variant="ghost" className="mt-3" onClick={() => navigate('/alerts')}>
        Alerts
      </Button>
      {/* 015 FR-1501. */}
      <Button variant="ghost" className="mt-3" onClick={() => navigate('/emergency')}>
        Emergency info
      </Button>
      {/* 014 FR-1401, FR-1435. */}
      {me.assistants && (
        <Button variant="ghost" className="mt-3" onClick={() => navigate('/assistants')}>
          AI assistants
        </Button>
      )}
      {/* 001 FR-052 (improvements IMP-030). */}
      <Button variant="ghost" className="mt-3" onClick={() => navigate('/help')}>
        <HelpIcon />
        Help: how this works
      </Button>
      <GoogleNotice />
      {notice && <Message tone="success">{notice}</Message>}
      {error && <Message tone="error">{error}</Message>}
      <Loading show={!members} error={error} onRetry={() => void load()} shape="line" />

      {/* 001 FR-059 (IMP-001): phones asking to sign in under an existing name. */}
      {isAdmin && requests.list.length > 0 && (
        <section className="mt-6" aria-labelledby="waiting-h">
          <h2 id="waiting-h" className="text-title font-bold">
            Waiting to sign in
          </h2>
          <ul className="-mx-5 mt-2 border-t border-line">
            {requests.list.map((r) => (
              <li key={r.id} className="border-b border-line px-5 py-3">
                <p className="font-bold break-words">
                  A new phone wants to sign in as {r.memberName}
                </p>
                {/* FR-069 (IMP-268): which kind of phone, and when. */}
                <p className="text-muted">{askedBy(r)}</p>
                {r.memberId === me.member.id && (
                  <p className="mt-1 font-bold">Is this you on a new phone?</p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    small
                    aria-label={`Let in: ${r.memberName}`}
                    onClick={() => setOpen({ kind: 'letIn', request: r })}
                  >
                    Let in
                  </Button>
                  <Button
                    small
                    variant="ghost"
                    aria-label={`Decline: ${r.memberName}`}
                    onClick={async () => {
                      setError(null);
                      try {
                        await api('POST', `/api/members/requests/${r.id}`, { letIn: false });
                        setNotice(`Declined. That phone was not let in as ${r.memberName}.`);
                      } catch (err) {
                        setError(messageOf(err));
                      }
                      await requests.load();
                    }}
                  >
                    Decline
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ul className="-mx-5 mt-4 border-t border-line">
        {members?.map((m) => {
          const self = m.id === me.member.id;
          return (
            <li
              key={m.id}
              className="flex min-h-[72px] flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3"
            >
              <div className="min-w-0">
                <p className="text-title font-bold break-words">
                  {m.name}
                  {m.isAdmin && (
                    <span className="ml-2 inline-block rounded-lg border-2 border-ink px-2 align-middle text-body font-bold">
                      Admin
                    </span>
                  )}
                </p>
                <p className="text-muted">{self ? 'You · active now' : lastActive(m.lastSeenAt)}</p>
              </div>
              {self ? (
                <Button small variant="ghost" onClick={() => setOpen({ kind: 'rename' })}>
                  Change name
                </Button>
              ) : (
                isAdmin && (
                  // FR-038 (IMP-017): Remove is on the row, not only inside Manage.
                  <div className="flex flex-wrap gap-2">
                    <Button
                      small
                      variant="ghost"
                      aria-label={`Manage ${m.name}`}
                      onClick={() => setOpen({ kind: 'manage', member: m })}
                    >
                      Manage
                    </Button>
                    <Button
                      small
                      variant="danger"
                      // Not "Remove <name>": that names the red button in the sheet it opens.
                      aria-label={`${m.name}: remove`}
                      onClick={() => setOpen({ kind: 'manage', member: m, remove: true })}
                    >
                      Remove
                    </Button>
                  </div>
                )
              )}
            </li>
          );
        })}
      </ul>

      {/* FR-036 (IMP-017): the two roles in plain words. */}
      <section className="mt-6" aria-labelledby="roles-h">
        <h2 id="roles-h" className="text-title font-bold">
          Who can do what
        </h2>
        <p className="mt-1">
          Everyone here can see {me.circle.recipientName}'s chart, mark doses given or skipped, add
          readings, change the schedule and share the invite link.
        </p>
        <p className="mt-2">
          <span className="font-bold">Admins</span> can also make or remove admins, remove people,
          change the PIN and make a new invite link.
        </p>
        <p className="mt-2 font-bold">{isAdmin ? 'You are an admin.' : 'You are a member.'}</p>
      </section>
      {me.circle.speech.company && (isAdmin || me.circle.speech.on) && (
        <SpeakSetting onChanged={refresh} />
      )}
      {me.circle.companion.company && (isAdmin || me.circle.companion.on) && (
        <CompanionSetting onChanged={refresh} />
      )}
      {isAdmin && <UrineAmounts onChanged={refresh} />}
      <ThisPhone />

      {/* 001 FR-028 (improvements IMP-056): a full-size button that asks first. */}
      <Button variant="ghost" className="mt-6" onClick={() => setConfirmOut(true)}>
        Sign out on this phone
      </Button>
      {/* FR-037 (IMP-017) */}
      <Button variant="danger" className="mt-4" onClick={() => setConfirmLeave(true)}>
        Leave the circle
      </Button>
      {confirmLeave && members && (
        <LeaveSheet
          name={me.circle.recipientName}
          lastAdmin={isAdmin && members.filter((m) => m.isAdmin).length <= 1}
          onClose={() => setConfirmLeave(false)}
          onLeft={signOut}
        />
      )}
      {confirmOut && (
        <Sheet title="Sign out on this phone?" onClose={() => setConfirmOut(false)}>
          <p className="mt-2">
            This phone stops getting {me.circle.recipientName}'s alerts. To come back you will need
            the invite link and the family PIN.
          </p>
          {outError && <Message tone="error">{outError}</Message>}
          <Button
            variant="danger-solid"
            className="mt-6"
            pendingLabel={signingOut && 'Signing out…'}
            onClick={async () => {
              setSigningOut(true);
              setOutError(null);
              try {
                // 007 FR-608: a signed-out phone must stop receiving Dad's alerts.
                const endpoint = await currentEndpoint().catch(() => null);
                await turnOff().catch(() => {});
                // 007 FR-609: the server drops it too, in case the unsubscribe above failed.
                await api('POST', '/api/logout', endpoint ? { endpoint } : undefined);
                signOut();
              } catch (err) {
                // 001 FR-028 (IMP-334): the server still has this phone signed in, so it says so
                // and stays; a phone the server no longer knows is signed out already.
                if (err instanceof ApiFailure && err.code === 'not_signed_in') signOut();
                else {
                  setOutError(messageOf(err));
                  setSigningOut(false);
                }
              }
            }}
          >
            Sign out
          </Button>
          <Button
            data-autofocus
            variant="ghost"
            className="mt-3"
            onClick={() => setConfirmOut(false)}
          >
            Cancel
          </Button>
        </Sheet>
      )}

      {open?.kind === 'rename' && (
        <RenameSheet
          current={me.member.name}
          memberId={me.member.id}
          onClose={() => setOpen(null)}
          onDone={async () => {
            setOpen(null);
            setNotice('Your name is updated.');
            await Promise.all([refresh(), load()]);
          }}
        />
      )}
      {open?.kind === 'letIn' && (
        <LetInSheet
          request={open.request}
          self={open.request.memberId === me.member.id}
          onClose={() => setOpen(null)}
          onDone={async (message) => {
            setOpen(null);
            setNotice(message);
            await requests.load();
          }}
        />
      )}
      {open?.kind === 'manage' && (
        <ManageSheet
          member={open.member}
          startRemove={open.remove}
          canDemote={open.member.isAdmin}
          onClose={() => setOpen(null)}
          onDone={async (message) => {
            setOpen(null);
            setNotice(message);
            await load();
          }}
        />
      )}
    </Screen>
  );
}

/** 017 FR-1701: an admin turns Speak on or off for everyone. */
function SpeakSetting({ onChanged }: { onChanged: () => Promise<void> }) {
  const { me } = useSession();
  const { on, company } = me.circle.speech;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="mt-6" aria-labelledby="speak-h">
      <h2 id="speak-h" className="text-title font-bold">
        Speak to log: {on ? 'on' : 'off'}
      </h2>
      <p className="mt-1">
        A Speak button on Today: say a reading, check it, save it. The recording is sent to{' '}
        {company} to be turned into text. This app does not keep it.
      </p>
      {error && <Message tone="error">{error}</Message>}
      {me.member.isAdmin && (
        <Button
          variant="ghost"
          className="mt-3"
          pendingLabel={saving && 'Saving…'}
          onClick={async () => {
            setSaving(true);
            setError(null);
            try {
              await api('POST', '/api/circle/speech', { on: !on });
              await onChanged();
            } catch (err) {
              setError(messageOf(err));
            }
            setSaving(false);
          }}
        >
          {on ? 'Turn off Speak' : 'Turn on Speak'}
        </Button>
      )}
    </section>
  );
}

/** 004 FR-352 (IMP-302): an admin sets the urine sheet's four quick amounts, for everyone. */
function UrineAmounts({ onChanged }: { onChanged: () => Promise<void> }) {
  const { me } = useSession();
  const amounts = me.circle.urineAmounts ?? QUICK_VOLUMES;
  const [draft, setDraft] = useState<string[] | null>(null);
  const [problems, setProblems] = useState<(string | null)[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { ref, focusError } = useFocusFirstError();
  const close = () => {
    setDraft(null);
    setProblems([]);
    setError(null);
  };
  return (
    <section className="mt-6" aria-labelledby="urine-amounts-h">
      <h2 id="urine-amounts-h" className="text-title font-bold">
        Urine amounts
      </h2>
      <p className="mt-1 tabular-nums">{urineAmountsText(amounts)}</p>
      <Button variant="ghost" className="mt-3" onClick={() => setDraft(amounts.map(String))}>
        Change amounts
      </Button>
      {draft && (
        <Sheet title="Urine amounts" onClose={close}>
          <form
            ref={ref}
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              const typed = draft.map((v) => (v.trim() === '' ? null : typedNumber(v)));
              // Each field says its own problem: out of range first, then not above the last.
              const found = typed.map((n, i) =>
                urineProblem(n) !== null
                  ? `Whole number, ${formatNumber(URINE.min)} to ${formatNumber(URINE.max)}.`
                  : i > 0 && typed[i - 1] !== null && n! <= typed[i - 1]!
                    ? 'More than the one before.'
                    : null,
              );
              setProblems(found);
              if (found.some(Boolean)) return focusError();
              setSaving(true);
              try {
                await api('POST', '/api/circle/urine-amounts', { amounts: typed });
                await onChanged();
                close();
              } catch (err) {
                setError(messageOf(err));
              }
              setSaving(false);
            }}
          >
            {draft.map((v, i) => (
              <Field
                key={i}
                label={`Amount ${i + 1} (mL)`}
                inputMode="numeric"
                value={v}
                error={problems[i] ?? null}
                onChange={(e) => setDraft(draft.map((d, j) => (j === i ? e.target.value : d)))}
              />
            ))}
            {error && <Message tone="error">{error}</Message>}
            <Button type="submit" className="mt-6" pendingLabel={saving && 'Saving…'}>
              Save
            </Button>
            <Button variant="ghost" className="mt-3" onClick={close}>
              Cancel
            </Button>
          </form>
        </Sheet>
      )}
    </section>
  );
}

/** 019 FR-1901: an admin turns Companion on, after reading what it is, or off. */
function CompanionSetting({ onChanged }: { onChanged: () => Promise<void> }) {
  const { me } = useSession();
  const { on, company } = me.circle.companion;
  const dad = me.circle.recipientName;
  const [asking, setAsking] = useState(false);
  const [number, setNumber] = useState('');
  const [paid, setPaid] = useState(false);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const goodNumber = isEmergencyNumber(number.trim());
  const save = async (body: object) => {
    setSaving(true);
    setError(null);
    try {
      await api('POST', '/api/circle/companion', body);
      setAsking(false);
      await onChanged();
    } catch (err) {
      setError(messageOf(err));
    }
    setSaving(false);
  };
  return (
    <section className="mt-6" aria-labelledby="companion-h">
      <h2 id="companion-h" className="text-title font-bold">
        Companion: {on ? 'on' : 'off'}
      </h2>
      <p className="mt-1">{dad} can talk with a voice AI.</p>
      {error && !asking && <Message tone="error">{error}</Message>}
      {me.member.isAdmin && (
        <Button
          variant="ghost"
          className="mt-3"
          pendingLabel={saving && !asking && 'Saving…'}
          onClick={() => (on ? void save({ on: false }) : setAsking(true))}
        >
          {on ? 'Turn off Companion' : 'Turn on Companion'}
        </Button>
      )}
      {asking && (
        <Sheet title="Turn on Companion?" onClose={() => setAsking(false)}>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              setTried(true);
              if (goodNumber && paid)
                void save({ on: true, number: number.trim(), paidPlan: true });
            }}
          >
            <Field
              label="Emergency number"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={number}
              error={tried && !goodNumber ? 'Type the number.' : null}
              onChange={(e) => setNumber(e.target.value)}
            />
            <label className="mt-5 flex min-h-12 items-center gap-3">
              <input
                type="checkbox"
                className=" size-6 shrink-0 accent-accent"
                checked={paid}
                onChange={(e) => setPaid(e.target.checked)}
              />
              <span>{company} billing is on</span>
            </label>
            {tried && !paid && <Message tone="error">Turn on billing first.</Message>}
            {error && <Message tone="error">{error}</Message>}
            <Button type="submit" className="mt-6" pendingLabel={saving && 'Saving…'}>
              Turn on
            </Button>
            <Button variant="ghost" className="mt-3" onClick={() => setAsking(false)}>
              Cancel
            </Button>
          </form>
        </Sheet>
      )}
    </section>
  );
}

/** FR-059: an admin's list of waiting phones, checked every 10 seconds while Family is open. */
function useRequests(isAdmin: boolean) {
  const [list, setList] = useState<JoinRequest[]>([]);
  const load = useCallback(async () => {
    if (!isAdmin) return;
    try {
      setList(await api<JoinRequest[]>('GET', '/api/members/requests'));
    } catch {
      /* the member list shows any connection trouble */
    }
  }, [isAdmin]);
  useEffect(() => {
    if (!isAdmin) return;
    void load();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 10_000);
    return () => clearInterval(t);
  }, [isAdmin, load]);
  return { list, load };
}

/** FR-069: "iPhone · 9:10 PM · 5 min ago", by this phone's clock. */
const askedBy = (r: JoinRequest) =>
  [r.device, clockTime(r.createdAt), ago(r.createdAt)].filter(Boolean).join(' · ');

/** FR-059: letting a phone in asks first, because it decides whose name is on what it logs. */
function LetInSheet({
  request,
  self,
  onClose,
  onDone,
}: {
  request: JoinRequest;
  /** FR-069: the request is under the admin's own name. */
  self: boolean;
  onClose: () => void;
  onDone: (message: string) => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = request.memberName;
  return (
    <Sheet title={`Let this phone in as ${name}?`} onClose={onClose}>
      <p className="mt-2">
        {self
          ? 'Only do this if it is your own new phone and you have it with you.'
          : `Only do this if ${name} told you it is their phone.`}{' '}
        Everything logged on it will show {name}&apos;s name.
      </p>
      <p className="mt-2 text-muted">{askedBy(request)}</p>
      {error && <Message tone="error">{error}</Message>}
      <Button
        className="mt-6"
        pendingLabel={pending && 'Letting in…'}
        onClick={async () => {
          setPending(true);
          setError(null);
          try {
            await api('POST', `/api/members/requests/${request.id}`, { letIn: true });
            await onDone(`Done. ${name}'s phone signs in by itself in a few seconds.`);
          } catch (err) {
            setError(messageOf(err));
            setPending(false);
          }
        }}
      >
        Let in
      </Button>
      <Button data-autofocus variant="ghost" className="mt-3" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

/** 001 FR-050, FR-051 (improvements IMP-028): settings for this phone only. */
function ThisPhone() {
  const [size, setSize] = useState<TextSize>(() => parseTextSize(readPref(KEYS.textSize)));
  const [theme, setTheme] = useState<Theme>(() => parseTheme(readPref(KEYS.theme)));
  return (
    <section className="mt-8" aria-labelledby="phone-h">
      <h2 id="phone-h" className="text-title font-bold">
        This phone
      </h2>
      <p className="mt-1 text-muted">These change only this phone, not anyone else's.</p>
      <Choice
        legend="Text size"
        name="text-size"
        options={TEXT_SIZES}
        value={size}
        onChange={(v) => {
          setSize(v);
          writePref(KEYS.textSize, v);
          applyPrefs();
        }}
      />
      <Choice
        legend="Light or dark"
        name="theme"
        hint="Automatic follows the phone's own setting."
        options={THEMES}
        value={theme}
        onChange={(v) => {
          setTheme(v);
          writePref(KEYS.theme, v);
          applyPrefs();
        }}
      />
      <GoogleAccount />
    </section>
  );
}

function RenameSheet({
  current,
  memberId,
  onClose,
  onDone,
}: {
  current: string;
  memberId: string;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [name, setName] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { ref, focusError } = useFocusFirstError();
  return (
    <Sheet title="Change your name" onClose={onClose}>
      <form
        ref={ref}
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          const v = validateName(name);
          if (!v.ok) return (setError(nameProblem(v.reason)), focusError());
          setPending(true);
          try {
            await api('PATCH', `/api/members/${memberId}`, { name: v.name });
            await onDone();
          } catch (err) {
            setError(messageOf(err));
            setPending(false);
            focusError();
          }
        }}
      >
        <Field
          label="Your name"
          hint="It changes on everything you have logged, too."
          value={name}
          onChange={(e) => setName(e.target.value)}
          limit={MEMBER_NAME_MAX}
          error={error}
          autoFocus
        />
        <Button type="submit" className="mt-6" pendingLabel={pending && 'Saving…'}>
          Save name
        </Button>
        <Button variant="ghost" className="mt-4" onClick={onClose}>
          Cancel
        </Button>
      </form>
    </Sheet>
  );
}

/** FR-037 (IMP-017): leaving asks first; the last admin is told why they cannot. */
function LeaveSheet({
  name,
  lastAdmin,
  onClose,
  onLeft,
}: {
  name: string;
  lastAdmin: boolean;
  onClose: () => void;
  onLeft: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet title="Leave the circle?" onClose={onClose}>
      {lastAdmin ? (
        <p className="mt-2">
          You are the only admin, so you can&apos;t leave yet. Make someone else an admin first
          (Manage, then Make admin), then you can leave.
        </p>
      ) : (
        <>
          <p className="mt-2">
            You will no longer see {name}&apos;s chart or get alerts, and every phone you use is
            signed out. Your name stays on what you logged. To come back you will need the invite
            link and the family PIN.
          </p>
          {error && <Message tone="error">{error}</Message>}
          <Button
            variant="danger-solid"
            className="mt-6"
            pendingLabel={pending && 'Leaving…'}
            onClick={async () => {
              setPending(true);
              setError(null);
              try {
                await turnOff().catch(() => {});
                await api('POST', '/api/members/leave');
                onLeft();
              } catch (err) {
                setError(messageOf(err));
                setPending(false);
              }
            }}
          >
            Leave the circle
          </Button>
        </>
      )}
      <Button data-autofocus variant="ghost" className="mt-3" onClick={onClose}>
        {lastAdmin ? 'Close' : 'Cancel'}
      </Button>
    </Sheet>
  );
}

function ManageSheet({
  member,
  startRemove = false,
  canDemote,
  onClose,
  onDone,
}: {
  member: Member;
  startRemove?: boolean;
  canDemote: boolean;
  onClose: () => void;
  onDone: (message: string) => Promise<void>;
}) {
  const [confirmRemove, setConfirmRemove] = useState(startRemove);
  const [changePin, setChangePin] = useState(true);
  const [newPin, setNewPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  async function toggleAdmin() {
    setPending('admin');
    try {
      await api('PATCH', `/api/members/${member.id}`, { isAdmin: !canDemote });
      await onDone(
        canDemote ? `${member.name} is no longer an admin.` : `${member.name} is now an admin.`,
      );
    } catch (err) {
      setError(messageOf(err));
      setPending(null);
    }
  }

  async function remove() {
    if (changePin && !PIN_RE.test(newPin)) return setError('The new PIN is 6 digits.');
    setPending('remove');
    try {
      await api('DELETE', `/api/members/${member.id}`);
      if (changePin) {
        // IMP-178: the removal is done; a PIN change that fails is said as that, not as a
        // failed removal (a second try could only fail: the member is gone).
        try {
          await setFamilyPin(newPin);
        } catch {
          await onDone(
            `${member.name} was removed, but the PIN was not changed. Change it in Invite someone.`,
          );
          return;
        }
        await onDone(
          `${member.name} was removed. The new PIN is ${newPin}. Everyone else is signed out: send them the link and tell them the PIN.`,
        );
      } else {
        await onDone(`${member.name} was removed.`);
      }
    } catch (err) {
      setError(messageOf(err));
      setPending(null);
    }
  }

  if (confirmRemove) {
    return (
      <Sheet title={`Remove ${member.name}?`} onClose={onClose}>
        <p className="mt-2 text-muted">
          Their phones will be signed out at once. Their name stays on what they logged.
        </p>
        <label className="mt-5 flex min-h-12 items-center gap-3 text-button font-bold">
          <input
            type="checkbox"
            checked={changePin}
            onChange={(e) => setChangePin(e.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg border-2 border-ink peer-checked:border-accent peer-checked:bg-accent peer-checked:text-on-accent peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-link"
          >
            {changePin && <CheckIcon />}
          </span>
          Also change the PIN
        </label>
        <p className="mt-1 text-muted">
          Without a new PIN they could join again with the old link.
        </p>
        {changePin && (
          <>
            <p className="mt-2 text-muted">{NEW_PIN_EFFECT}</p>
            <PinInput label="New 6-digit PIN" big={false} value={newPin} onChange={setNewPin} />
          </>
        )}
        {error && <Message tone="error">{error}</Message>}
        <Button
          variant="danger-solid"
          className="mt-6"
          onClick={() => void remove()}
          pendingLabel={pending === 'remove' && 'Removing…'}
        >
          Remove {member.name}
        </Button>
        <Button data-autofocus variant="ghost" className="mt-4" onClick={onClose}>
          Cancel
        </Button>
      </Sheet>
    );
  }

  return (
    <Sheet title={member.name} onClose={onClose}>
      <p className="mt-2 text-muted">{lastActive(member.lastSeenAt)}</p>
      {error && <Message tone="error">{error}</Message>}
      <Button
        variant="ghost"
        className="mt-6"
        onClick={() => void toggleAdmin()}
        pendingLabel={pending === 'admin' && 'Saving…'}
      >
        {canDemote ? 'Remove admin rights' : 'Make admin'}
      </Button>
      <p className="mt-2 text-muted">
        Admins can remove people, change the PIN and make a new link.
      </p>
      <Button variant="danger" className="mt-6" onClick={() => setConfirmRemove(true)}>
        Remove from the circle
      </Button>
      <Button variant="ghost" className="mt-4" onClick={onClose}>
        Close
      </Button>
    </Sheet>
  );
}
