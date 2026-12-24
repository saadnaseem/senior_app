import { useEffect, useState } from 'react';
import { PIN_RE } from '../../shared/pin';
import { api, messageOf } from '../api';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { PinInput } from '../components/PinInput';
import { Heading, Screen } from '../components/Screen';
import { useLocation, useTitle } from '../router';
import { NEW_PIN_EFFECT, setFamilyPin } from '../pin';
import { useSession } from '../session';

/** FR-017, FR-018, FR-022. */
export function Invite() {
  useTitle('Invite someone');
  const { me } = useSession();
  const { search } = useLocation();
  const [url, setUrl] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(
    search.get('created') ? 'The circle is ready. Now invite the family.' : null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ inviteUrl: string }>('GET', '/api/circle/invite')
      .then((r) => setUrl(r.inviteUrl))
      .catch((err) => setError(messageOf(err)));
  }, []);

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <Screen tabs="family">
      <Heading sub="Send this link, then tell them the PIN yourself. The PIN is not in the link.">
        Invite someone
      </Heading>
      {notice && <Message tone="success">{notice}</Message>}
      {error && <Message tone="error">{error}</Message>}

      <label htmlFor="invite-url" className="mt-6 block font-bold">
        Invite link
      </label>
      <input
        id="invite-url"
        readOnly
        value={url ?? ''}
        // Daily review 2026-12-10 (001 FR-063): say the link is on its way, not an empty box.
        placeholder={error ? '' : 'Loading link…'}
        aria-busy={!url && !error}
        onFocus={(e) => e.target.select()}
        className="mt-2 block min-h-14 w-full truncate rounded-xl border-2 border-ink bg-surface px-4 font-mono text-body"
      />
      {canShare && (
        <Button
          className="mt-4"
          disabled={!url}
          pendingLabel={!url && !error && 'Loading link…'}
          onClick={() =>
            void navigator
              .share({ title: `${me.circle.recipientName}'s care circle`, url: url! })
              .catch(() => undefined)
          }
        >
          Share link
        </Button>
      )}
      <Button
        variant={canShare ? 'ghost' : 'primary'}
        className="mt-4"
        disabled={!url}
        pendingLabel={!url && !error && 'Loading link…'}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url!);
            setNotice('Link copied.');
          } catch {
            setError('Could not copy. Press and hold the link to copy it.');
          }
        }}
      >
        Copy link
      </Button>

      {me.member.isAdmin && (
        <AdminTools
          onNewLink={(u) => {
            setUrl(u);
            setNotice('New link made. The old link no longer works.');
          }}
          onNewPin={(pin) =>
            setNotice(
              `PIN changed to ${pin}. Everyone else is signed out: send them the link and tell them the new PIN.`,
            )
          }
        />
      )}
    </Screen>
  );
}

function AdminTools({
  onNewLink,
  onNewPin,
}: {
  onNewLink: (url: string) => void;
  onNewPin: (pin: string) => void;
}) {
  const { me } = useSession();
  const [mode, setMode] = useState<'none' | 'pin' | 'link'>('none');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function run(fn: () => Promise<void>) {
    setPending(true);
    setError(null);
    try {
      await fn();
      setMode('none');
      setPin('');
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mt-10 border-t-2 border-line pt-6" aria-labelledby="admin-tools">
      <h2 id="admin-tools" className="text-title font-bold">
        Admin
      </h2>

      {mode === 'pin' ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!PIN_RE.test(pin)) return setError('The new PIN is 6 digits.');
            void run(async () => {
              await setFamilyPin(pin);
              onNewPin(pin);
            });
          }}
        >
          <PinInput label="New 6-digit PIN" big={false} value={pin} onChange={setPin} autoFocus />
          <p className="mt-2 text-muted">
            {NEW_PIN_EFFECT}
            {me.assistants && ' AI assistants are disconnected.'}
          </p>
          {error && <Message tone="error">{error}</Message>}
          <Button type="submit" className="mt-4" pendingLabel={pending && 'Saving…'}>
            Save new PIN
          </Button>
          <Button variant="ghost" className="mt-4" onClick={() => setMode('none')}>
            Cancel
          </Button>
        </form>
      ) : (
        <Button variant="ghost" className="mt-4" onClick={() => setMode('pin')}>
          Change the PIN
        </Button>
      )}

      {mode === 'link' ? (
        <div className="mt-4">
          <Message>Make a new link? The old link stops working at once.</Message>
          {error && <Message tone="error">{error}</Message>}
          <Button
            className="mt-4"
            pendingLabel={pending && 'Making link…'}
            onClick={() =>
              void run(async () => {
                const r = await api<{ inviteUrl: string }>('POST', '/api/circle/invite/rotate');
                onNewLink(r.inviteUrl);
              })
            }
          >
            Yes, make a new link
          </Button>
          <Button variant="ghost" className="mt-4" onClick={() => setMode('none')}>
            Cancel
          </Button>
        </div>
      ) : (
        mode === 'none' && (
          <Button variant="ghost" className="mt-4" onClick={() => setMode('link')}>
            Make a new link
          </Button>
        )
      )}
      <p className="mt-2 text-muted">
        A new link stops the old one working. Nobody already signed in is affected.
      </p>
    </section>
  );
}
