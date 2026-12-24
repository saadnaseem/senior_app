// 019 FR-1933: an open call for help, at the very top of Today, until someone is on it.
import { useCallback, useEffect, useState } from 'react';
import type { CompanionInfo } from '../../shared/companion';
import { formatHHMM, utcToLocal } from '../../shared/tz';
import { api, messageOf } from '../api';
import { useLive } from '../live';
import { Button } from './Button';
import { Message } from './Message';

export function HelpCard({ name, zone }: { name: string; zone: string }) {
  const [alarm, setAlarm] = useState<CompanionInfo['alarm']>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<CompanionInfo>('GET', '/api/companion')
      .then((i) => setAlarm(i.alarm))
      .catch(() => {});
  }, []);
  useEffect(load, [load]);
  useLive(load);
  if (!alarm || alarm.answeredBy) return null;
  return (
    // The band below it pulls itself up by the page's top padding.
    <div className="mb-10">
      <Message tone="error" reveal>
        <p className="text-title">{name} asked for help</p>
        <p className="mt-1">
          At {formatHHMM(utcToLocal(alarm.at, zone).hhmm)}, on {alarm.from}’s phone.
        </p>
        {alarm.reason && (
          <p dir="auto" className="mt-1 break-words">
            “{alarm.reason}”
          </p>
        )}
        {error && <p className="mt-2">{error}</p>}
        <Button
          variant="danger-solid"
          className="mt-3"
          pendingLabel={saving && 'Saving…'}
          onClick={async () => {
            setSaving(true);
            setError(null);
            try {
              const r = await api<Pick<CompanionInfo, 'alarm'>>(
                'POST',
                `/api/companion/help/${alarm.id}/answer`,
                {},
              );
              setAlarm(r.alarm);
            } catch (err) {
              setError(messageOf(err));
            }
            setSaving(false);
          }}
        >
          I’m on it
        </Button>
      </Message>
    </div>
  );
}
