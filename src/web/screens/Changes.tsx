import { useEffect, useState } from 'react';
import type { ScheduleChange } from '../../shared/types';
import { api, messageOf } from '../api';
import { serverNow } from '../clock';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Heading, Loading, Screen } from '../components/Screen';
import { ago, changeText, shortDate } from '../format';
import { formatHHMM, utcToLocal } from '../../shared/tz';
import { useSession } from '../session';
import { navigate, useTitle } from '../router';

/** FR-108. 002 FR-146 (IMP-142): called Schedule changes; each shows its clock time too. */
export function Changes() {
  useTitle('Schedule changes');
  const { me } = useSession();
  const zone = me.circle.timeZone;
  const today = utcToLocal(serverNow(), zone).date;
  const when = (at: string) => {
    const l = utcToLocal(at, zone);
    return `${l.date === today ? '' : `${shortDate(l.date)}, `}${formatHHMM(l.hhmm)}`;
  };
  const [changes, setChanges] = useState<ScheduleChange[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<ScheduleChange[]>('GET', '/api/schedule/changes')
      .then(setChanges)
      .catch((err) => setError(messageOf(err)));
  }, []);

  return (
    <Screen tabs="schedule">
      <Heading sub="The latest 50 changes to the schedule, newest first.">Schedule changes</Heading>
      {error && <Message tone="error">{error}</Message>}
      <Loading show={!changes} error={error} shape="line" />
      {changes && changes.length === 0 && <p className="mt-6 text-muted">No changes yet.</p>}
      {changes && changes.length > 0 && (
        <ul className="-mx-5 mt-4 border-t border-line">
          {changes.map((c, i) => (
            <li key={i} className="border-b border-line px-5 py-3">
              <p className="break-words">
                <span className="font-bold">{c.memberName}</span>{' '}
                {changeText(c.change, c.itemName, c.fields)}
              </p>
              <p className="text-muted">
                {ago(c.at)} · {when(c.at)}
              </p>
            </li>
          ))}
        </ul>
      )}
      <Button variant="ghost" className="mt-6" onClick={() => navigate('/schedule')}>
        Back to the schedule
      </Button>
      {/* FR-712 (008), IMP-274: the last words say where the rest is. */}
      <p className="mt-6 text-muted">Doses and readings are in All activity.</p>
      <Button variant="ghost" className="mt-3" onClick={() => navigate('/history/activity')}>
        See all activity
      </Button>
    </Screen>
  );
}
