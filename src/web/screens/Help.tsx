import type { ReactNode } from 'react';
import { Button } from '../components/Button';
import { PrivacyLink } from '../components/PrivacyLink';
import { Heading, Screen } from '../components/Screen';
import { AlertIcon, BellIcon, CheckIcon, ClockIcon, SkipIcon } from '../components/icons';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="mt-8" aria-labelledby={id}>
      <h2 id={id} className="text-title font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Term({ name, children }: { name: ReactNode; children: ReactNode }) {
  return (
    <li className="border-b border-line py-3">
      <p className="flex items-center gap-2 font-bold">{name}</p>
      <p className="mt-1">{children}</p>
    </li>
  );
}

/** 001 FR-052 (improvements IMP-030): how the app works, in plain words. */
export function Help() {
  useTitle('Help');
  const { me } = useSession();
  const dad = me.circle.recipientName;
  return (
    <Screen tabs="family">
      <button
        type="button"
        onClick={() => navigate('/family')}
        className="min-h-12 font-bold text-link underline"
      >
        Back to Family
      </button>
      <Heading sub={`How the family keeps ${dad}'s care chart.`}>Help</Heading>

      <Part id="help-today" title="Marking a dose on Today">
        <ul className="mt-2 border-t border-line">
          <Term name="Given">
            Tap it when {dad} has had the dose. Everyone sees your name and the time at once.
          </Term>
          <Term name="Skip">
            Use it when a dose was not given on purpose. Pick or type a reason, so the family knows
            why.
          </Term>
          <Term name="Undo">
            Tapped the wrong one? Undo opens the dose again. The chart still remembers what
            happened.
          </Term>
          <Term name="Change time">
            If it was given earlier than you marked it, set the real time.
          </Term>
          <Term name="Snooze 10 min and End alarm">
            Snooze quiets a reminder for everyone for 10 minutes. End alarm stops it on your phone
            only; the dose stays open for everyone else.
          </Term>
        </ul>
      </Part>

      <Part id="help-readings" title="Log a reading">
        <p className="mt-2">
          Use the Log a reading buttons on Today for blood pressure, urine and anything else the
          family keeps track of. The Day field starts on today; change it to add a reading you
          forgot, up to 30 days back. It is then on that day&apos;s page in History.
        </p>
      </Part>

      <Part id="help-as-needed" title="As-needed medicines">
        <p className="mt-2">
          A medicine given only when it is needed has no set times and never sends alerts. Today
          shows when it was last given and by whom. If it is too soon, or the day&apos;s limit is
          reached, the app asks before it saves another dose.
        </p>
      </Part>

      <Part id="help-status" title="What the labels mean">
        <ul className="mt-2 border-t border-line">
          <Term
            name={
              <>
                <CheckIcon /> Given
              </>
            }
          >
            Done, with who and when.
          </Term>
          <Term
            name={
              <>
                <BellIcon /> Due now
              </>
            }
          >
            It is time for this dose.
          </Term>
          <Term
            name={
              <>
                <AlertIcon /> Overdue
              </>
            }
          >
            More than 30 minutes late and nobody has marked it.
          </Term>
          <Term
            name={
              <>
                <ClockIcon /> Later
              </>
            }
          >
            Not time yet.
          </Term>
          <Term
            name={
              <>
                <SkipIcon /> Skipped
              </>
            }
          >
            Not given on purpose, with the reason.
          </Term>
          <Term
            name={
              <>
                <AlertIcon /> Not marked
              </>
            }
          >
            The day ended and nobody said if it was given. If you know, open that day in History and
            mark it, up to 30 days back.
          </Term>
        </ul>
      </Part>

      <Part id="help-alerts" title="Alerts">
        <p className="mt-2">
          At each dose time, phones with alerts on get a reminder. If nobody marks the dose within
          30 minutes, everyone is told it is overdue. After that a reminder comes every 15 minutes
          until the dose is 2 hours late; that last one says it is the last. The dose stays on Today
          until someone marks it or the day ends; after that it is on History. Marking it Given or
          Skipped stops the alerts. Turn alerts on for your phone in Family, then Alerts.
        </p>
      </Part>

      <Part id="help-who" title="Who sees what">
        <p className="mt-2">
          Everyone in the family circle sees the same chart and can log on it: Today, History,
          readings and the schedule. Your name is shown on everything you log. Admins can also
          remove people, change the PIN and make a new invite link. A new PIN signs out every other
          phone until it is entered there. Nobody outside the circle can see anything
          {me.assistants && ', except an AI assistant a member has connected'}. The doctor report
          leaves the app only if you print or send it.
        </p>
        <p className="mt-2">
          If someone keeps typing a wrong PIN, new phones cannot join for 15 minutes, or until the
          next day after many wrong PINs; admins are told when that happens. An admin can stop it by
          making a new invite link in Family.
        </p>
        <p className="mt-2">
          Your name can only be picked on a phone you have used before, so nobody can log as you. On
          a new phone, or after clearing the phone&apos;s data, tap your name and ask an admin: they
          tap Let in on the Family screen.
        </p>
        <PrivacyLink className="mt-2" />
      </Part>

      <Part id="help-phone" title="This phone">
        <p className="mt-2">
          Text size and light or dark are on the Family screen, under This phone. They change only
          this phone. The app uses its own text size, not the phone's text setting.
        </p>
      </Part>

      <Button className="mt-8" onClick={() => navigate('/')}>
        Go to Today
      </Button>
    </Screen>
  );
}
