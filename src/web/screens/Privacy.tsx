import type { ReactNode } from 'react';
import { Heading, Screen } from '../components/Screen';
import { canGoBack, navigate, useTitle } from '../router';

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

function List({ children }: { children: ReactNode }) {
  return <ul className="mt-2 list-disc space-y-2 pl-6">{children}</ul>;
}

/**
 * 018 FR-1860: what is stored, where, who sees it, what leaves the app, how to get a copy and how
 * to delete. The same page signed in or out. Every sentence was checked against the code on
 * 2026-12-24 (018 validation, FR-1860): change the code and this page together.
 */
export function Privacy() {
  useTitle('Privacy');
  return (
    <Screen>
      <button
        type="button"
        onClick={() => (canGoBack() ? history.back() : navigate('/'))}
        className="min-h-12 font-bold text-link underline"
      >
        Back
      </button>
      <Heading sub="What this care chart keeps, where, and who can see it.">Privacy</Heading>

      <Part id="privacy-stored" title="What is stored">
        <List>
          <li>
            The chart: medicines and other items, their times, each dose given or skipped, readings
            such as blood pressure, notes, and the emergency info the family types in.
          </li>
          <li>
            Names: the person cared for and each family member. Every entry shows who logged it and
            when.
          </li>
          <li>
            If you link a Google account: its email, name and Google&apos;s ID for it. Never your
            Google password, and no key to your Google account.
          </li>
          <li>
            For signing in: the family PIN, scrambled so it cannot be read back, a sign-in cookie on
            each phone, and a count of wrong PIN tries by phone and network address.
          </li>
          <li>
            For alerts: the address your phone gives for alerts, and the family Telegram group if
            one is connected.
          </li>
          <li>
            If Companion is used: when each talk started, how long it was, and each call for help
            with a few words on why. Nothing else that was said.
          </li>
        </List>
        <p className="mt-2">
          Your phone keeps the app&apos;s screens and its own settings, such as text size. It does
          not keep the chart.
        </p>
      </Part>

      <Part id="privacy-where" title="Where it is kept">
        <p className="mt-2">
          On Cloudflare, the company whose servers run this app and hold its database. Cloudflare
          also keeps the app&apos;s technical log: errors and how long things took.
        </p>
      </Part>

      <Part id="privacy-who" title="Who can see it">
        <List>
          <li>
            The family: everyone who joined with the invite link and the family PIN. They all see
            the same chart and each other&apos;s names.
          </li>
          <li>Whoever set this app up on Cloudflare can read its database.</li>
          <li>
            An AI assistant, only if an admin allows assistants and a family member connects one. It
            reads and logs as that member.
          </li>
        </List>
        <p className="mt-2">
          Nobody else. Search engines are told not to list the app. The doctor report and the
          download leave the app only when you print, send or save them.
        </p>
      </Part>

      <Part id="privacy-leaves" title="What is sent to other companies">
        <List>
          <li>
            Alerts on a phone go through the alert service of the phone or browser maker, such as
            Apple or Google. They are locked so only your phone can read them.
          </li>
          <li>
            Telegram alerts go through Telegram to the family group. They name the person and the
            dose or reading.
          </li>
          <li>
            Speak is off until an admin turns it on. Then each recording, with the names of the
            items on the chart, is sent to Google&apos;s Gemini AI to be turned into text. Where the
            app has no Google key, Cloudflare&apos;s AI does this instead. This app keeps only the
            entries you save, not the recording or the words.
          </li>
          <li>
            Companion is off until an admin turns it on. Then what is said goes to Google&apos;s
            Gemini AI as it is said, with the person&apos;s name and the parts of the chart it asks
            for. This app keeps no sound, and no words except the few on why help was called.
          </li>
          <li>
            Signing in with Google asks Google only who you are: your email and name. Google learns
            that you signed in to this app.
          </li>
        </List>
        <p className="mt-2">These companies handle what they receive under their own rules.</p>
      </Part>

      <Part id="privacy-ads" title="Advertising and tracking">
        <p className="mt-2">
          None. The app shows no adverts and runs no tracking or analytics code. Only its own files
          run, and it loads nothing from other sites. It does note how long screens take to open,
          with no name attached.
        </p>
      </Part>

      <Part id="privacy-copy" title="Get a copy">
        <p className="mt-2">
          Any family member can: open History, then Download all data. It saves one file with the
          whole chart as tables that open in any spreadsheet.
        </p>
      </Part>

      <Part id="privacy-delete" title="Delete">
        <List>
          <li>
            A reading: Remove. A dose: Undo. It leaves the chart, but All activity and the download
            still show that it was logged and taken back, and by whom.
          </li>
          <li>
            Yourself: Family, then Leave the circle. An admin can also remove you. Your phones are
            signed out and your Google details are deleted. What you logged stays, with your name.
          </li>
          <li>Your Google details only: Family, then Unlink Google.</li>
          <li>
            Everything: there is no button. Ask whoever set this app up; they delete the database on
            Cloudflare.
          </li>
        </List>
      </Part>
    </Screen>
  );
}
