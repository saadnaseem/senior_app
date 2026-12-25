// 019 FR-1933: an open call for help, at the very top of Today, until someone is on it.
import { useEffect, useMemo, useState } from 'react';
import type { CompanionInfo } from '../../shared/companion';
import { formatHHMM, utcToLocal } from '../../shared/tz';
import { api, messageOf } from '../api';
import { latestOnly, useLive } from '../live';
import { Button } from './Button';
import { Message } from './Message';

export function HelpCard({ name, zone }: { name: string; zone: string }) {
  const [alarm, setAlarm] = useState<CompanionInfo['alarm']>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useMemo(
    () =>
      latestOnly(
        () => api<CompanionInfo>('GET', '/api/companion'),
        (i) => setAlarm(i.alarm),
        () => {},
      ),
    [],
  );
  useLive(load);
  // IMP-360: a live socket can die without a word, so it also asks every minute, as Today does.
  useEffect(() => {
    void load();
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 60_000);
    return () => window.clearInterval(t);
  }, [load]);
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
              void load(); // drops an older reply still on its way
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
