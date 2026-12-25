import { useMemo, useState, type FormEvent } from 'react';
import { MEMBER_NAME_MAX, RECIPIENT_NAME_MAX, nameProblem, validateName } from '../../shared/names';
import { PIN_RE } from '../../shared/pin';
import { ApiFailure, api, messageOf } from '../api';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Message } from '../components/Message';
import { PinInput } from '../components/PinInput';
import { PrivacyLink } from '../components/PrivacyLink';
import { useFocusFirstError } from '../focus';
import { Heading, Screen } from '../components/Screen';
import { navigate, useTitle } from '../router';

type Errors = Partial<Record<'setupCode' | 'recipientName' | 'adminName' | 'pin', string>>;

/** FR-001 / FR-002: shown only while no circle exists. */
export function Setup({ onDone }: { onDone: () => Promise<void> }) {
  useTitle('Set up');
  const zones = useMemo(() => Intl.supportedValuesOf('timeZone'), []);
  const [setupCode, setSetupCode] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [timeZone, setTimeZone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [adminName, setAdminName] = useState('');
  const [pin, setPin] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { ref, focusError } = useFocusFirstError();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    if (!setupCode.trim()) next.setupCode = 'Enter the setup code.';
    const r = validateName(recipientName, RECIPIENT_NAME_MAX);
    if (!r.ok) next.recipientName = nameProblem(r.reason, RECIPIENT_NAME_MAX);
    const a = validateName(adminName);
    if (!a.ok) next.adminName = nameProblem(a.reason);
    if (!PIN_RE.test(pin)) next.pin = 'The PIN is 6 digits.';
    setErrors(next);
    setFailure(null);
    if (Object.keys(next).length) return focusError();

    setPending(true);
    try {
      await api('POST', '/api/setup', { setupCode, recipientName, timeZone, adminName, pin });
      await onDone();
      navigate('/invite?created=1', { replace: true });
    } catch (err) {
      if (err instanceof ApiFailure && err.code === 'setup_code_wrong') {
        setErrors({ setupCode: err.message });
        focusError();
      } else {
        setFailure(messageOf(err));
      }
      setPending(false);
    }
  }

  return (
    <Screen>
      <Heading sub="You only do this once. Then you invite the family.">
        Set up the care circle
      </Heading>
      {/* 018 FR-1860: before the fields, so opening it loses nothing typed. */}
      <PrivacyLink className="mt-2" />
      <form ref={ref} onSubmit={submit} noValidate>
        <Field
          label="Setup code"
          hint="The code chosen when the app was deployed."
          value={setupCode}
          onChange={(e) => setSetupCode(e.target.value)}
          autoComplete="off"
          error={errors.setupCode}
        />
        <Field
          label="Who is being cared for?"
          hint="For example, Dad. The family will see this name."
          value={recipientName}
          onChange={(e) => setRecipientName(e.target.value)}
          limit={RECIPIENT_NAME_MAX}
          error={errors.recipientName}
        />
        <div className="mt-5">
          <label htmlFor="tz" className="block font-bold">
            Their time zone
          </label>
          <p id="tz-hint" className="text-muted">
            Schedules follow this time. Usually the same as this phone.
          </p>
          <select
            id="tz"
            aria-describedby="tz-hint"
            value={timeZone}
            onChange={(e) => setTimeZone(e.target.value)}
            className="mt-2 block min-h-14 w-full rounded-xl border-2 border-ink bg-surface px-4 text-button text-ink"
          >
            {zones.map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </div>
        <Field
          label="Your name"
          hint="Shown on everything you log."
          value={adminName}
          onChange={(e) => setAdminName(e.target.value)}
          autoComplete="given-name"
          limit={MEMBER_NAME_MAX}
          error={errors.adminName}
        />
        <PinInput
          label="Choose a 6-digit family PIN"
          big={false}
          value={pin}
          onChange={setPin}
          describedBy={errors.pin ? 'pin-err' : 'pin-hint'}
          invalid={Boolean(errors.pin)}
        />
        <p id="pin-hint" className="mt-2 text-muted">
          Everyone uses this PIN once, when they join.
        </p>
        {errors.pin && (
          <p id="pin-err" role="alert" className="mt-2 font-bold text-over-text">
            {errors.pin}
          </p>
        )}
        {failure && <Message tone="error">{failure}</Message>}
        <Button type="submit" className="mt-6" pendingLabel={pending && 'Creating…'}>
          Create circle
        </Button>
      </form>
    </Screen>
  );
}
