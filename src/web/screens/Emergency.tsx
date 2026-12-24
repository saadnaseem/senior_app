// 015-emergency (D-041): allergies, conditions, medicines, contacts — one tap from Today.
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { limitsText } from '../../shared/asNeeded';
import { EMERGENCY_LIMITS, isPhone, type EmergencyInfo } from '../../shared/emergency';
import { formatHHMM } from '../../shared/tz';
import type { EmergencyBody } from '../../shared/types';
import { ApiFailure, api, messageOf } from '../api';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { KindTag } from '../components/KindTag';
import { Message } from '../components/Message';
import { Heading, Loading, Screen } from '../components/Screen';
import { PhoneIcon, PlusIcon } from '../components/icons';
import { ago } from '../format';
import { latestOnly, useLive } from '../live';
import { DISCARD, navigate, useLeaveGuard, useTitle } from '../router';
import { useSession } from '../session';

type Problems = Record<string, string>;

const MESSAGES: Record<string, string> = {
  allergies: `Up to ${EMERGENCY_LIMITS.long} characters.`,
  conditions: `Up to ${EMERGENCY_LIMITS.long} characters.`,
  notes: `Up to ${EMERGENCY_LIMITS.long} characters.`,
  dob: `Up to ${EMERGENCY_LIMITS.dob} characters.`,
};

/** FR-1507: the same rules as the server, so mistakes show before saving. */
function check(info: EmergencyInfo): Problems {
  const p: Problems = {};
  const len = (s: string) => [...s.trim()].length;
  if (len(info.allergies) > EMERGENCY_LIMITS.long) p.allergies = MESSAGES.allergies!;
  if (len(info.conditions) > EMERGENCY_LIMITS.long) p.conditions = MESSAGES.conditions!;
  if (len(info.notes) > EMERGENCY_LIMITS.long) p.notes = MESSAGES.notes!;
  if (len(info.dob) > EMERGENCY_LIMITS.dob) p.dob = MESSAGES.dob!;
  info.contacts.forEach((c, i) => {
    if (!c.name.trim()) p[`contacts.${i}.name`] = 'Add a name, or remove this contact.';
    if (!isPhone(c.phone))
      p[`contacts.${i}.phone`] = 'Use digits, spaces and + ( ) - only, like +92 21 3486 1234.';
  });
  return p;
}

export function Emergency() {
  const { me } = useSession();
  const dad = me.circle.recipientName;
  useTitle('Emergency info');
  const [data, setData] = useState<EmergencyBody | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<EmergencyInfo | null>(null);
  const [opened, setOpened] = useState('');
  const [baseVersion, setBaseVersion] = useState(0);
  const [problems, setProblems] = useState<Problems>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // FR-1510: an answer asked for before a save can land after it; an older version never
  // replaces a newer one on the screen.
  const show = useCallback(
    (next: EmergencyBody) => setData((d) => (d && next.version < d.version ? d : next)),
    [],
  );
  const load = useMemo(
    () =>
      latestOnly(
        () => api<EmergencyBody>('GET', '/api/emergency'),
        (next) => {
          show(next);
          setLoadError(null);
        },
        (err) => setLoadError(messageOf(err)),
      ),
    [show],
  );
  useEffect(() => void load(), [load]);
  useLive(() => void load()); // FR-1510
  // 001: typed text is not lost by a stray tap on a tab, or by an app update.
  const dirty = editing !== null && JSON.stringify(editing) !== opened;
  useLeaveGuard(dirty);

  function startEdit() {
    if (!data) return;
    setEditing(structuredClone(data.info));
    setOpened(JSON.stringify(data.info));
    setBaseVersion(data.version);
    setProblems({});
    setError(null);
    setNotice(null);
  }

  async function save() {
    if (!editing) return;
    const p = check(editing);
    setProblems(p);
    if (Object.keys(p).length) {
      setError('Please check the parts marked below.');
      return;
    }
    setPending(true);
    setError(null);
    try {
      const saved = await api<EmergencyBody>('PUT', '/api/emergency', {
        version: baseVersion,
        info: editing,
      });
      show(saved);
      setEditing(null);
      setNotice('Saved. Everyone in the family sees it now.');
      window.scrollTo({ top: 0 });
    } catch (err) {
      // FR-1506: someone else saved first; show theirs and keep nothing silently.
      if (err instanceof ApiFailure && err.code === 'emergency_conflict' && err.data.latest) {
        const latest = err.data.latest as EmergencyBody;
        show(latest);
        setEditing(null);
      }
      if (err instanceof ApiFailure && Array.isArray(err.data.fields)) {
        const f: Problems = {};
        for (const k of err.data.fields as string[]) f[k] = MESSAGES[k] ?? 'Please check this.';
        setProblems(f);
      }
      setError(messageOf(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Screen tabs="today">
      <div className="flex items-start justify-between gap-3">
        <Heading sub={`What to know about ${dad} in an emergency.`}>Emergency info</Heading>
      </div>
      {loadError && <Message tone="error">{loadError}</Message>}
      <Loading show={!data} error={loadError} onRetry={() => void load()} />
      {notice && <Message tone="success">{notice}</Message>}
      {error && <Message tone="error">{error}</Message>}

      {data && !editing && <View data={data} dad={dad} />}
      {data && editing && (
        <Editor
          info={editing}
          problems={problems}
          onChange={setEditing}
          pending={pending}
          onSave={() => void save()}
          onCancel={() => {
            if (dirty && !window.confirm(DISCARD)) return; // FR-1506
            setEditing(null);
            setError(null);
            setProblems({});
          }}
        />
      )}

      {data && !editing && (
        <div data-print-hide>
          <Button className="mt-8" onClick={startEdit}>
            Edit emergency info
          </Button>
          <Button variant="ghost" className="mt-3" onClick={() => window.print()}>
            Print or save as PDF
          </Button>
          <Button variant="ghost" className="mt-3" onClick={() => navigate('/')}>
            Back to Today
          </Button>
          {data.history.length > 0 && (
            <section className="mt-8" aria-labelledby="em-hist">
              <h2 id="em-hist" className="text-title font-bold">
                Changes
              </h2>
              <ul className="-mx-5 mt-2 border-t border-line">
                {data.history.map((h, i) => (
                  <li key={i} className="border-b border-line px-5 py-3">
                    <p className="break-words">
                      <span className="font-bold">{h.by}</span>{' '}
                      {h.parts.length ? `changed ${h.parts.join(', ')}` : 'saved'}
                    </p>
                    <p className="text-muted">{ago(h.at)}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Screen>
  );
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section className="mt-6" aria-labelledby={id}>
      <h2 id={id} className="text-title font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

const Text = ({ value }: { value: string }) =>
  value.trim() ? (
    <p className="mt-1 text-button whitespace-pre-line break-words">{value}</p>
  ) : (
    <p className="mt-1 text-muted">Not added</p>
  );

/** FR-1502: the parts, in order. */
function View({ data, dad }: { data: EmergencyBody; dad: string }) {
  const { info, medicines } = data;
  return (
    <>
      {data.updatedBy && data.updatedAt && (
        <p className="mt-3 text-muted">
          Updated {ago(data.updatedAt)} by {data.updatedBy}
        </p>
      )}
      <Part title="Allergies">
        <Text value={info.allergies} />
      </Part>
      <Part title="Conditions">
        <Text value={info.conditions} />
      </Part>
      <Part title="Medicines">
        {/* FR-1503: read live from the schedule. */}
        <p className="mt-1 text-muted">From {dad}'s schedule, as it is now.</p>
        {medicines.length === 0 ? (
          <p className="mt-2 text-muted">No medicines on the schedule.</p>
        ) : (
          <ul className="-mx-5 mt-2 border-t border-line">
            {medicines.map((m, i) => (
              <li
                key={i}
                className="flex min-h-[72px] items-start gap-3 border-b border-line px-5 py-3"
              >
                <KindTag kind={m.kind} />
                <div className="min-w-0 flex-1">
                  <p className="font-bold break-words">{m.name}</p>
                  {m.doseText && <p className="break-words">{m.doseText}</p>}
                  <p className="text-muted">
                    {m.asNeeded
                      ? `As needed${limitsText(m.asNeeded) === 'No limits' ? '' : ` · ${limitsText(m.asNeeded).toLowerCase()}`}`
                      : m.times.map(formatHHMM).join(', ')}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Part>
      <Part title="Doctors and contacts">
        {info.contacts.length === 0 ? (
          <p className="mt-1 text-muted">Not added</p>
        ) : (
          <ul className="-mx-5 mt-2 border-t border-line">
            {info.contacts.map((c, i) => (
              <li
                key={i}
                className="flex min-h-[72px] flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-5 py-3"
              >
                <div className="max-w-full grow">
                  <p className="font-bold break-words">{c.name}</p>
                  {c.role && <p className="text-muted break-words">{c.role}</p>}
                </div>
                {/* FR-1504: tap to call, 48 px or more; under a long name (NFR-220). */}
                <a
                  href={`tel:${c.phone.replace(/[^0-9+]/g, '')}`}
                  className="inline-flex min-h-12 max-w-full items-center gap-2 rounded-xl border-2 border-accent-text px-4 font-bold text-accent-text tabular-nums"
                  aria-label={`Call ${c.name}, ${c.phone}`}
                >
                  <PhoneIcon />
                  {c.phone}
                </a>
              </li>
            ))}
          </ul>
        )}
      </Part>
      <Part title="Date of birth">
        <Text value={info.dob} />
      </Part>
      <Part title="Other notes">
        <Text value={info.notes} />
      </Part>
    </>
  );
}

function Area({
  label,
  hint,
  value,
  error,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  error?: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  const used = [...value].length;
  return (
    <div className="mt-5">
      <label htmlFor={id} className="block font-bold">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-muted">
          {hint}
        </p>
      )}
      <textarea
        id={id}
        rows={3}
        value={value}
        maxLength={EMERGENCY_LIMITS.long}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(' ') || undefined
        }
        className="mt-2 block w-full rounded-xl border-2 border-ink bg-surface px-4 py-3 text-button text-ink"
      />
      <p className="mt-1 text-right text-muted tabular-nums">
        <span className="sr-only">Characters used: </span>
        {used}/{EMERGENCY_LIMITS.long}
      </p>
      {error && (
        <p id={`${id}-err`} role="alert" className="mt-2 font-bold text-over-text">
          {error}
        </p>
      )}
    </div>
  );
}

function Editor({
  info,
  problems,
  pending,
  onChange,
  onSave,
  onCancel,
}: {
  info: EmergencyInfo;
  problems: Problems;
  pending: boolean;
  onChange: (i: EmergencyInfo) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const set = (patch: Partial<EmergencyInfo>) => onChange({ ...info, ...patch });
  const setContact = (i: number, patch: Partial<EmergencyInfo['contacts'][number]>) =>
    set({ contacts: info.contacts.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <Area
        label="Allergies"
        hint='Medicines, foods, anything else. Write "None known" if there are none.'
        value={info.allergies}
        error={problems.allergies}
        onChange={(v) => set({ allergies: v })}
      />
      <Area
        label="Conditions"
        hint="Like diabetes, high blood pressure, a past stroke."
        value={info.conditions}
        error={problems.conditions}
        onChange={(v) => set({ conditions: v })}
      />
      <p className="mt-5 text-muted">
        Medicines come from the schedule, so they are always current.
      </p>

      <fieldset className="mt-6">
        <legend className="text-title font-bold">Doctors and contacts</legend>
        {info.contacts.map((c, i) => (
          <div key={i} className="mt-4 rounded-xl border-2 border-line px-4 pb-4">
            <Field
              label="Name"
              value={c.name}
              limit={EMERGENCY_LIMITS.name}
              error={problems[`contacts.${i}.name`]}
              onChange={(e) => setContact(i, { name: e.target.value })}
            />
            <Field
              label="Role or relation (optional)"
              hint='Like "GP", "Heart doctor" or "Son".'
              value={c.role}
              limit={EMERGENCY_LIMITS.role}
              onChange={(e) => setContact(i, { role: e.target.value })}
            />
            <Field
              label="Phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={c.phone}
              limit={EMERGENCY_LIMITS.phone}
              error={problems[`contacts.${i}.phone`]}
              onChange={(e) => setContact(i, { phone: e.target.value })}
            />
            <Button
              small
              variant="ghost"
              className="mt-4"
              onClick={() => set({ contacts: info.contacts.filter((_, j) => j !== i) })}
            >
              Remove {c.name.trim() || 'this contact'}
            </Button>
          </div>
        ))}
        {info.contacts.length < EMERGENCY_LIMITS.contacts && (
          <Button
            variant="ghost"
            className="mt-4"
            onClick={() => set({ contacts: [...info.contacts, { name: '', role: '', phone: '' }] })}
          >
            <PlusIcon />
            Add a contact
          </Button>
        )}
      </fieldset>

      <Field
        label="Date of birth (optional)"
        hint='Any form, like "3 March 1948".'
        value={info.dob}
        limit={EMERGENCY_LIMITS.dob}
        error={problems.dob}
        onChange={(e) => set({ dob: e.target.value })}
      />
      <Area
        label="Other notes (optional)"
        hint="Blood group, preferred hospital, where the papers are kept."
        value={info.notes}
        error={problems.notes}
        onChange={(v) => set({ notes: v })}
      />
      <Button type="submit" className="mt-6" pendingLabel={pending && 'Saving…'}>
        Save
      </Button>
      <Button variant="ghost" className="mt-3" onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}
