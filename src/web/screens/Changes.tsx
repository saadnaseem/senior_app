import { useEffect, useState } from 'react';
import type { FieldChange } from '../../shared/schedule';
import { formatHHMM } from '../../shared/tz';
import type { ScheduleChange } from '../../shared/types';
import { api, messageOf } from '../api';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Heading, Loading, Screen } from '../components/Screen';
import { ago } from '../format';
import { navigate, useTitle } from '../router';

const FIELD_LABEL: Record<FieldChange['field'], string> = {
  name: 'name',
  doseText: 'dose',
  usualBy: 'usually done by',
  times: 'times',
  unit: 'unit',
  range: 'limits',
};

function show(v: FieldChange['before']): string {
  if (v === null) return 'none';
  if (Array.isArray(v)) return v.length ? v.map(formatHHMM).join(', ') : 'anytime';
  return `“${v}”`;
}

function describe(c: ScheduleChange): string {
  if (c.change === 'add') return `added ${c.itemName}`;
  if (c.change === 'stop') return `stopped ${c.itemName}`;
  const parts = c.fields.map((f) => `${FIELD_LABEL[f.field]} ${show(f.before)} → ${show(f.after)}`);
  return `changed ${c.itemName}: ${parts.join('; ')}`;
}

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
                <span className="font-bold">{c.memberName}</span> {describe(c)}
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
