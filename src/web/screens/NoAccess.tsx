import { useState } from 'react';
import { AdminGoogle } from '../components/AdminGoogle';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Message } from '../components/Message';
import { Screen } from '../components/Screen';
import { BAD_LINK_TEXT, inviteTokenFrom } from '../format';
import { navigate, useTitle } from '../router';

/** FR-012 / FR-023: signed out, removed, or a link that no longer works. FR-035: next steps. */
export function NoAccess({ linkInvalid = false }: { linkInvalid?: boolean }) {
  useTitle(linkInvalid ? 'Link no longer works' : 'Not signed in');
  return (
    <Screen>
      <div className="flex min-h-[70dvh] flex-col justify-center">
        {linkInvalid ? (
          <>
            <h1 className="text-heading font-extrabold tracking-tight">
              This link no longer works
            </h1>
            <p className="mt-2">{BAD_LINK_TEXT}</p>
          </>
        ) : (
          <>
            <h1 className="text-heading font-extrabold tracking-tight">
              Ask the family for the invite link
            </h1>
            <p className="mt-2 text-muted">
              This phone isn&apos;t signed in to the care circle. Anyone already in the circle can
              send you the link from the Family screen.
            </p>
            <h2 className="mt-6 text-title font-bold">How to get back in</h2>
            <ol className="mt-2 list-decimal space-y-2 pl-6">
              <li>
                Ask someone in the family to send you the invite link. They find it on Family, under
                &ldquo;Invite someone&rdquo;.
              </li>
              <li>Open the link on this phone.</li>
              <li>Enter the family PIN, then pick your name.</li>
            </ol>
            <Message>
              If you opened a link and landed here, that link no longer works. Ask for a new one.
            </Message>
          </>
        )}
        <PasteLink />
        <AdminGoogle />
      </div>
    </Screen>
  );
}

/** FR-035: a link copied from a message opens here without leaving the app. */
function PasteLink() {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="mt-6"
      onSubmit={(e) => {
        e.preventDefault();
        const token = inviteTokenFrom(text);
        if (!token)
          return setError(
            'That is not an invite link. Paste the whole link, the one with "/join/" in it.',
          );
        setError(null);
        navigate(`/join/${encodeURIComponent(token)}`);
      }}
    >
      <Field
        label="Already have the link? Paste it here"
        value={text}
        onChange={(e) => setText(e.target.value)}
        error={error}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        inputMode="url"
      />
      <Button type="submit" variant="ghost" className="mt-4">
        Open the link
      </Button>
    </form>
  );
}
