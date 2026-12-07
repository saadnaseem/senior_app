import { Message } from '../components/Message';
import { Screen } from '../components/Screen';
import { useTitle } from '../router';

/** FR-012 / FR-023: signed out, removed, or a link that no longer works. */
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
            <p className="mt-2 text-muted">Ask the family for a new one.</p>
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
            <Message>
              If you opened a link and landed here, that link no longer works. Ask for a new one.
            </Message>
          </>
        )}
      </div>
    </Screen>
  );
}
