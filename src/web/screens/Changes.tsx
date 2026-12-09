import { useEffect, useState } from 'react';
import type { ScheduleChange } from '../../shared/types';
import { api, messageOf } from '../api';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Heading, Loading, Screen } from '../components/Screen';
import { ago, changeText } from '../format';
import { navigate, useTitle } from '../router';

/** FR-108. */
export function Changes() {
  useTitle('Recent changes');
  const [changes, setChanges] = useState<ScheduleChange[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<ScheduleChange[]>('GET', '/api/schedule/changes')
      .then(setChanges)
      .catch((err) => setError(messageOf(err)));
  }, []);

  return (
    <Screen tabs="schedule">
      <Heading sub="The latest 50 changes to the schedule, newest first.">Recent changes</Heading>
      {error && <Message tone="error">{error}</Message>}
      <Loading show={!changes} error={error} />
      {changes && changes.length === 0 && <p className="mt-6 text-muted">No changes yet.</p>}
      {changes && changes.length > 0 && (
        <ul className="-mx-5 mt-4 border-t border-line">
          {changes.map((c, i) => (
            <li key={i} className="border-b border-line px-5 py-3">
              <p className="break-words">
                <span className="font-bold">{c.memberName}</span>{' '}
                {changeText(c.change, c.itemName, c.fields)}
              </p>
              <p className="text-muted">{ago(c.at)}</p>
            </li>
          ))}
        </ul>
      )}
      {/* FR-712 (008): doses and readings are in All activity. */}
      <p className="mt-6 text-muted">Doses given and readings recorded are in All activity.</p>
      <Button variant="ghost" className="mt-3" onClick={() => navigate('/history/activity')}>
        See all activity
      </Button>
      <Button variant="ghost" className="mt-3" onClick={() => navigate('/schedule')}>
        Back to the schedule
      </Button>
    </Screen>
  );
}
