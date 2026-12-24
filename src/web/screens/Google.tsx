// 018 (D-037): Google sign-in as the family sees it: the account on Family, and the sheets.
import { useEffect, useState } from 'react';
import { api, messageOf } from '../api';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Sheet } from '../components/Sheet';
import { startGoogle, type GoogleAsk } from '../google';
import { useSession, type Session } from '../session';

/** FR-1831, FR-1833: what an admin should do about their Google account, at the top of Family. */
export function GoogleNotice() {
  const { me } = useSession();
  if (!me.google || !me.member.isAdmin) return null;
  if (!me.google.email)
    return (
      <Message>
        <p>
          Link a Google account so only you can use admin tools, and so you can get back in on a new
          phone.
        </p>
        <Button small variant="ghost" className="mt-3" onClick={startGoogle}>
          Link Google
        </Button>
      </Message>
    );
  if (me.google.linkedAdmins > 1) return null;
  return <Message>Add a second admin in case this Google account is lost.</Message>;
}

/** FR-1810, FR-1813, FR-1814: this member's Google account, under "This phone". */
export function GoogleAccount() {
  const { me, refresh } = useSession();
  const [asking, setAsking] = useState(false);
  if (!me.google) return null;
  const { email } = me.google;
  return (
    <div className="mt-6">
      <h3 className="font-bold">Google account</h3>
      {email ? (
        <>
          <p className="mt-1 break-words">{email}</p>
          <p className="mt-1 text-muted">You can sign in with it on a new phone.</p>
          <Button variant="ghost" className="mt-3" onClick={() => setAsking(true)}>
            Unlink Google
          </Button>
        </>
      ) : (
        <>
          <p className="mt-1 text-muted">Link one to get back in on a new phone without the PIN.</p>
          <Button variant="ghost" className="mt-3" onClick={startGoogle}>
            Sign in with Google
          </Button>
        </>
      )}
      {asking && email && (
        <UnlinkSheet
          email={email}
          onClose={() => setAsking(false)}
          onDone={async () => {
            await refresh();
            setAsking(false);
          }}
        />
      )}
    </div>
  );
}

function UnlinkSheet({
  email,
  onClose,
  onDone,
}: {
  email: string;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet title="Unlink Google?" onClose={onClose}>
      <p className="mt-2 break-words">
        {email} will no longer sign you in here. On a new phone you will need the invite link and
        the family PIN.
      </p>
      {error && <Message tone="error">{error}</Message>}
      <Button
        variant="danger-solid"
        className="mt-6"
        pendingLabel={pending && 'Unlinking…'}
        onClick={async () => {
          setPending(true);
          setError(null);
          try {
            await api('DELETE', '/api/google/link');
            await onDone();
          } catch (err) {
            setError(messageOf(err));
            setPending(false);
          }
        }}
      >
        Unlink Google
      </Button>
      <Button data-autofocus variant="ghost" className="mt-3" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

/** FR-1822, FR-1854: why nothing changed. */
const WHY: Record<Exclude<GoogleAsk, 'needed' | 'link' | 'confirmed'>, string> = {
  not_linked:
    'This Google account is not linked to anyone in this family. Join with the invite link and PIN, then link it in Family.',
  other: 'That is not the Google account linked to your name here. Choose the linked one.',
  cancelled: 'Google sign-in was cancelled. Nothing changed.',
  state:
    'This sign-in did not start on this phone, or it took longer than 10 minutes. Please try again.',
  email: 'This Google account has no verified email address.',
  failed: 'Google sign-in did not finish. Please try again.',
  locked: 'Too many tries. Try again in 15 minutes.',
};

/** The sheet over whatever screen is open: an admin tool needs Google, or Google just answered. */
export function GoogleSheet({
  ask,
  session,
  onClose,
}: {
  ask: GoogleAsk;
  session: Session | null;
  onClose: () => void;
}) {
  if (ask === 'link') return session ? <LinkSheet session={session} onClose={onClose} /> : null;
  if (ask === 'needed') {
    const email = session?.me.google?.email;
    return (
      <Sheet title="Sign in with Google to use admin tools" onClose={onClose}>
        <p className="mt-2 break-words">
          {email
            ? `Use ${email}. Admin tools then work on this phone for 30 minutes.`
            : 'An admin here uses Google, so admin tools need it. You will link your own account next.'}
        </p>
        <Button className="mt-6" onClick={startGoogle}>
          Sign in with Google
        </Button>
        <Button variant="ghost" className="mt-3" onClick={onClose}>
          Not now
        </Button>
      </Sheet>
    );
  }
  const done = ask === 'confirmed';
  return (
    <Sheet
      title={done ? 'Admin tools are open' : 'You are not signed in with Google'}
      onClose={onClose}
    >
      <p className="mt-2">
        {done
          ? 'They work on this phone for 30 minutes. If you were in the middle of something, do it again now.'
          : WHY[ask]}
      </p>
      <Button data-autofocus className="mt-6" onClick={onClose}>
        OK
      </Button>
    </Sheet>
  );
}

/** FR-1810: links only on Link. */
function LinkSheet({ session, onClose }: { session: Session; onClose: () => void }) {
  const { me, refresh } = session;
  const [email, setEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    api<{ email: string }>('GET', '/api/google/pending')
      .then((r) => setEmail(r.email))
      .catch((err) => setError(messageOf(err)));
  }, []);

  const cancel = () => {
    void api('POST', '/api/google/cancel').catch(() => {});
    onClose();
  };
  async function link() {
    setPending(true);
    setError(null);
    try {
      await api('POST', '/api/google/link');
      await refresh();
      onClose();
    } catch (err) {
      setError(messageOf(err));
      setPending(false);
    }
  }

  return (
    <Sheet
      title={email ? `Link ${email} to ${me.member.name}?` : 'Link a Google account'}
      onClose={cancel}
    >
      {email && (
        <p className="mt-2">
          You can then sign in as {me.member.name} on a new phone with this Google account.
          {me.member.isAdmin && ' Admin tools will need it.'}
        </p>
      )}
      {error && <Message tone="error">{error}</Message>}
      <Button data-autofocus variant="ghost" className="mt-6" onClick={cancel}>
        Cancel
      </Button>
      {email && (
        <Button className="mt-3" pendingLabel={pending && 'Linking…'} onClick={() => void link()}>
          Link
        </Button>
      )}
    </Sheet>
  );
}
