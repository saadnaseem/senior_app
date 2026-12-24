import { useEffect, useState } from 'react';
import { api, shown } from '../api';
import { startGoogle } from '../google';
import { Button } from './Button';

type Status = { setupNeeded: boolean; google?: true };
const STATUS = '/api/setup/status';

/** 018 FR-1820: below the PIN path on the signed-out screens. Nothing where Google is off. */
export function AdminGoogle() {
  const [on, setOn] = useState(() => Boolean(shown<Status>(STATUS)?.data.google));
  useEffect(() => {
    if (shown(STATUS)) return; // the app asked when it opened
    api<Status>('GET', STATUS)
      .then((s) => setOn(Boolean(s.google)))
      .catch(() => {});
  }, []);
  if (!on) return null;
  return (
    <Button variant="ghost" className="mt-8" onClick={startGoogle}>
      Admin? Sign in with Google
    </Button>
  );
}
