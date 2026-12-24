import { useState } from 'react';
import { exportYears, exportZip, mergeExports, type ExportBody } from '../../shared/export';
import { zoneLabel } from '../../shared/report';
import { careDate } from '../../shared/tz';
import { api, messageOf } from '../api';
import { serverNow } from '../clock';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Heading, Screen } from '../components/Screen';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';

const FILES: [string, string][] = [
  ['doses.csv', 'every dose that came due: given, skipped or not marked, with who and when'],
  ['blood_pressure.csv', 'every reading, with pulse'],
  ['urine.csv', 'every urine entry in mL'],
  ['other.csv', 'every entry for items added as Other, with its unit and note'],
  ['as_needed.csv', 'every dose given of an as-needed medicine'],
  ['daily_summary.csv', 'one row per day, the same numbers as History'],
  ['schedule.csv', 'every version of the schedule and who changed it'],
  ['audit_log.csv', 'every entry ever saved, including undone and removed ones'],
  ['data.json', 'the raw records, for programs'],
  ['README.txt', 'what every column means'],
];

/** FR-1001, FR-1009. */
export function Export() {
  useTitle('Export data');
  const { me } = useSession();
  const [busy, setBusy] = useState<string | false>(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const download = async () => {
    setBusy('Preparing…');
    setError(null);
    setSaved(null);
    try {
      // FR-1010 (IMP-251): one year at a time, joined here.
      const { startDate, timeZone } = me.circle;
      const years = exportYears(startDate, careDate(serverNow(), timeZone));
      const parts: ExportBody[] = [];
      for (const year of years) {
        if (years.length > 1) setBusy(`Getting ${year}…`);
        parts.push(await api<ExportBody>('GET', `/api/export?year=${year}`));
      }
      const { fileName, bytes } = exportZip(mergeExports(parts));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setSaved(fileName);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen tabs="history">
      <button
        type="button"
        onClick={() => navigate('/history')}
        className="min-h-12 font-bold text-link underline"
      >
        Back to History
      </button>
      <Heading
        sub={`Everything in ${me.circle.recipientName}'s care chart, from the first day to now, as one ZIP file.`}
      >
        Export data
      </Heading>

      <p className="mt-4 font-bold">
        The file holds health information. Keep it somewhere private and share it only with people
        who should see it.
      </p>

      {error && <Message tone="error">{error}</Message>}
      {saved && (
        <Message tone="success">
          Saved {saved}. On iPhone it is in the Files app, under Downloads.
        </Message>
      )}
      <Button className="mt-6" onClick={() => void download()} pendingLabel={busy}>
        Download all data
      </Button>

      {/* FR-1012: the button first, then what is inside. */}
      <h2 className="mt-8 text-title font-bold">What is inside</h2>
      <p className="mt-2">
        Files that open in Excel, Numbers or Google Sheets. Times are {me.circle.recipientName}'s
        local time, {zoneLabel(me.circle.timeZone)}.
      </p>
      <ul className="mt-2 border-t border-line" aria-label="Files">
        {FILES.map(([name, what]) => (
          <li key={name} className="border-b border-line py-2">
            <span className="block font-bold">{name}</span>
            <span className="block text-muted">{what}</span>
          </li>
        ))}
      </ul>
    </Screen>
  );
}
