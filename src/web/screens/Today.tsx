import { Button } from '../components/Button';
import { Heading, Screen } from '../components/Screen';
import { PlusIcon } from '../components/icons';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';

/** Placeholder until feature 003 (Today checklist) lands. */
export function Today() {
  useTitle('Today');
  const { me } = useSession();
  return (
    <Screen tabs="today">
      <Heading sub={`Signed in as ${me.member.name}.`}>{me.circle.recipientName}</Heading>
      <section className="mt-8 rounded-xl border-2 border-line bg-surface px-5 py-5">
        <h2 className="text-title font-bold">The daily checklist is coming next</h2>
        <p className="mt-2 text-muted">
          Insulin, medicines, blood pressure and urine will appear here once the schedule is set up.
          For now, get everyone into the circle.
        </p>
        <Button className="mt-5" onClick={() => navigate('/invite')}>
          <PlusIcon />
          Invite someone
        </Button>
      </section>
    </Screen>
  );
}
