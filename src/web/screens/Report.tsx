import { limitsText } from '../../shared/asNeeded';
import { useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import {
  dayCount,
  daysInRange,
  percent,
  rangeFieldProblems,
  reportDate,
  sameNameNotes,
  shortenedRange,
  tickBoxes,
  zoneLabel,
  type MedicineListBody,
  type ReportBody,
} from '../../shared/report';
import { entryText, formatMl } from '../../shared/measurements';
import { durationText } from '../../shared/today';
import { bpDayParts, bpPartLine, bpStats, seriesLine, urineLine } from '../../shared/trends';
import { addDays, careDate, formatHHMM, utcToLocal } from '../../shared/tz';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Heading, Loading, Screen, Updating } from '../components/Screen';
import { useLoader } from '../loader';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';
import { serverNow } from '../clock';

const QUICK = [7, 30, 90] as const;
const ml = formatMl;

/** FR-901 – FR-909. */
export function Report() {
  useTitle('Doctor report');
  const { me } = useSession();
  const zone = me.circle.timeZone;
  const today = careDate(serverNow(), zone);
  const start = me.circle.startDate;
  const clamp = (d: string) => (d < start ? start : d);
  // FR-910: keep what was asked for, so a range cut at the chart's start can say so.
  const [wanted, setWanted] = useState(addDays(today, -29));
  const from = clamp(wanted);
  const [to, setTo] = useState(today);
  const [picked, setPicked] = useState<number | null>(30);
  // FR-920: say which date is wrong, under it, and do not ask the server until it is fixed.
  const problems = rangeFieldProblems(from, to, today);
  const bad = Boolean(problems.from || problems.to);

  // FR-292 (IMP-191): the report on screen, and on paper, is always the picked range's.
  const { data, updating, error, reload } = useLoader<ReportBody>(
    bad ? null : `/api/report?from=${from}&to=${to}`,
  );

  // FR-938 (IMP-303): the medicine list is print only; which of the two goes on the paper.
  const list = useLoader<MedicineListBody>('/api/report/medicines').data;
  const [paper, setPaper] = useState<'report' | 'list'>('report');
  const print = (what: typeof paper) => {
    flushSync(() => setPaper(what));
    window.print();
  };

  const quick = (n: number) => {
    setWanted(addDays(today, -(n - 1)));
    setTo(today);
    setPicked(n);
  };
  const isQuick = (n: number) => picked === n;
  const cut = shortenedRange(wanted, to, start);

  return (
    <Screen tabs="history">
      <div data-print-hide>
        <button
          type="button"
          onClick={() => navigate('/history')}
          className="min-h-12 font-bold text-link underline"
        >
          Back to History
        </button>
        {/* FR-937 */}
        <Heading>Doctor report</Heading>
        <div role="group" aria-label="Range" className="mt-4 grid grid-cols-3 gap-2">
          {QUICK.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={isQuick(n)}
              onClick={() => quick(n)}
              className={`min-h-12 rounded-xl border-2 border-accent-text font-bold ${
                isQuick(n) ? 'bg-accent text-on-accent' : 'bg-transparent text-accent-text'
              }`}
            >
              {n} days
            </button>
          ))}
        </div>
        {/* IMP-169: side by side only where both dates fit whole; on a phone the year was cut. */}
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DateField
            label="From"
            value={from}
            min={start}
            max={to}
            error={problems.from}
            onChange={(v) => {
              setWanted(v);
              setPicked(null);
            }}
          />
          <DateField
            label="To"
            value={to}
            min={from}
            max={today}
            error={problems.to}
            onChange={(v) => {
              setTo(v);
              setPicked(null);
            }}
          />
        </div>
        {cut ? (
          <Message>
            {me.circle.recipientName}'s chart started on {reportDate(cut.start)}, so this report
            covers {dayCount(cut.days)}, not {dayCount(cut.wanted)}.
          </Message>
        ) : null}
        <Updating show={updating} />
        {error && <Message tone="error">{error}</Message>}
        <Loading show={!data && !bad} error={error} onRetry={() => void reload()} shape="card" />
        <Button className="mt-4" disabled={!data || updating} onClick={() => print('report')}>
          Print or save as PDF
        </Button>
        {/* FR-938 */}
        <Button variant="ghost" className="mt-3" disabled={!list} onClick={() => print('list')}>
          Print medicine list
        </Button>
      </div>

      {data && (
        <div data-print-hide={paper === 'list' ? true : undefined}>
          <ReportDoc data={data} zone={zone} />
        </div>
      )}
      {list && paper === 'list' && <MedicineList data={list} zone={zone} />}
    </Screen>
  );
}

function DateField({
  label,
  value,
  min,
  max,
  error,
  onChange,
}: {
  label: string;
  value: string;
  min: string;
  max: string;
  error?: string;
  onChange: (v: string) => void;
}) {
  const id = `report-${label.toLowerCase()}`;
  return (
    <div>
      <label htmlFor={id} className="block font-bold">
        {label}
      </label>
      <input
        id={id}
        type="date"
        value={value}
        min={min}
        max={max}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="mt-2 block min-h-14 w-full rounded-xl border-2 border-ink bg-surface px-3 text-ink tabular-nums"
      />
      {/* FR-920 */}
      {error && (
        <p id={`${id}-err`} role="alert" className="mt-2 font-bold text-over-text">
          {error}
        </p>
      )}
    </div>
  );
}

function Table({
  caption,
  head,
  rows,
  foot,
}: {
  caption: string;
  head: string[];
  rows: ReactNode[][];
  foot?: ReactNode[];
}) {
  return (
    // 010 FR-931 (IMP-076): on a phone each row stacks (styles.css `.report-table`); on paper and
    // wider screens it stays a table, scrolling in its own box if it must.
    <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label={caption}>
      {/* Explicit roles: some browsers drop table semantics once the rows are display:block. */}
      <table role="table" className="report-table w-full text-left">
        <caption className="sr-only">{caption}</caption>
        <thead role="rowgroup">
          <tr role="row" className="border-b-2 border-ink">
            {head.map((h, i) => (
              <th
                key={h}
                scope="col"
                role="columnheader"
                className={`py-2 pr-2 font-bold break-normal whitespace-nowrap hyphens-none ${i > 0 ? 'text-right' : ''}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((r, i) => (
            <tr key={i} role="row" className="border-b border-line">
              {r.map((cell, j) => (
                <td
                  key={j}
                  role="cell"
                  data-label={j > 0 ? head[j] : undefined}
                  className={`py-2 pr-2 ${j > 0 ? 'text-right whitespace-nowrap tabular-nums' : '[overflow-wrap:anywhere]'}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {foot && (
          <tfoot role="rowgroup">
            <tr role="row" className="border-t-2 border-ink font-bold">
              {foot.map((cell, j) => (
                <td
                  key={j}
                  role="cell"
                  data-label={j > 0 ? head[j] : undefined}
                  className={`py-2 pr-2 ${j > 0 ? 'text-right whitespace-nowrap tabular-nums' : ''}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="mt-8 break-inside-avoid-page" aria-labelledby={id}>
      <h3 id={id} className="text-title font-bold">
        {title}
      </h3>
      {children}
    </section>
  );
}

const CHANGE_WORD = { add: 'Added', edit: 'Changed', stop: 'Stopped' } as const;

/** FR-933: a name in a table cell wraps anywhere but never narrows below 8 characters. */
function Name({ children }: { children: ReactNode }) {
  return <span className="block min-w-[8ch] [overflow-wrap:anywhere]">{children}</span>;
}

/** FR-938: an empty box to tick on paper. */
const Box = () => (
  <span aria-hidden className="mr-1.5 inline-block size-4 border-2 border-ink align-[-2px]" />
);

/**
 * FR-938 to FR-940 (IMP-303): the medicine list, on paper only: what he takes, when each was last
 * given, and empty boxes for today.
 */
function MedicineList({ data, zone }: { data: MedicineListBody; zone: string }) {
  const made = utcToLocal(data.generatedAt, zone);
  const at = (iso: string) => {
    const l = utcToLocal(iso, zone);
    return `${reportDate(l.date)}, ${formatHHMM(l.hhmm)}`;
  };
  return (
    <article data-medicine-list className="hidden print:block" aria-labelledby="ml-h">
      <h2 id="ml-h" className="text-heading font-extrabold tracking-tight">
        Medicine list: {data.recipientName}
      </h2>
      <p className="mt-1">
        {reportDate(made.date)}, {formatHHMM(made.hhmm)} ·{' '}
        {zoneLabel(zone, new Date(data.generatedAt))} · {data.generatedBy}
      </p>
      {data.items.length === 0 ? (
        <p className="mt-3">No medicines on the schedule.</p>
      ) : (
        <table className="mt-3 w-full text-left">
          <thead>
            <tr className="border-b-2 border-ink">
              {['Medicine', 'Today', 'Last given'].map((h) => (
                <th key={h} scope="col" className="py-1 pr-3 font-bold whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.items.map((i) => (
              <tr key={i.itemId} className="border-b border-line align-top">
                <td className="py-1 pr-3 [overflow-wrap:anywhere]">
                  <span className="font-bold">{i.name}</span>
                  {i.doseText && <> {i.doseText}</>}
                </td>
                <td className="py-1 pr-3 tabular-nums">
                  {i.asNeeded && (
                    <span className="block">
                      As needed · {limitsText(i.asNeeded).toLowerCase()}
                    </span>
                  )}
                  {i.asNeeded
                    ? Array.from({ length: tickBoxes(i) }, (_, n) => (
                        <span key={n} className="mr-3 inline-block whitespace-nowrap">
                          <Box />
                          <span className="inline-block w-12 border-b border-ink" />
                        </span>
                      ))
                    : i.times.map((t) => (
                        <span key={t} className="mr-3 inline-block whitespace-nowrap">
                          <Box />
                          {formatHHMM(t)}
                        </span>
                      ))}
                </td>
                <td className="py-1 tabular-nums">{i.lastGivenAt ? at(i.lastGivenAt) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </article>
  );
}

function ReportDoc({ data, zone }: { data: ReportBody; zone: string }) {
  const at = (iso: string) => {
    const l = utcToLocal(iso, zone);
    return `${reportDate(l.date)}, ${formatHHMM(l.hhmm)}`;
  };
  const made = utcToLocal(data.generatedAt, zone);
  const notes = sameNameNotes(data.items); // FR-934
  const bp = bpStats(data.bp);
  const bpParts = bpDayParts(data.bp, zone); // FR-941
  // FR-906 (IMP-290): today, when the report ends on it, is a part day.
  const today = made.date;
  const urine = urineLine(
    data.urine.map((u) => ({ date: u.date, urineTotalMl: u.totalMl })),
    today,
  );
  const t = data.totals;
  return (
    <article className="mt-8" aria-labelledby="report-h">
      <header>
        <h2 id="report-h" className="text-heading font-extrabold tracking-tight">
          Care report: {data.recipientName}
        </h2>
        <p className="mt-1 font-bold">
          {reportDate(data.from)} to {reportDate(data.to)} ·{' '}
          {dayCount(daysInRange(data.from, data.to))}
        </p>
        <p className="mt-1 text-muted">
          {/* FR-932: the zone in words, not its IANA id. */}
          Times are {data.recipientName}'s local time, {zoneLabel(zone, new Date(data.generatedAt))}
          . Made {reportDate(made.date)}, {formatHHMM(made.hhmm)} by {data.generatedBy}, from the
          family's care chart.
        </p>
      </header>

      <Part id="r-doses" title="Doses">
        {data.items.length === 0 ? (
          <p className="mt-1">No doses were due in this range.</p>
        ) : (
          <>
            <p className="mt-1">
              {t.given} of {t.due} doses given ({percent(t.given, t.due)}%) · {t.skipped} skipped ·{' '}
              {t.notMarked} not marked
            </p>
            <Table
              caption="Doses by item"
              head={['Item', 'Due', 'Given', 'Skipped', 'Not marked']}
              rows={data.items.map((i) => [
                <>
                  <Name>
                    {i.name}
                    {notes.has(i.itemId) && (
                      <span className="font-normal text-muted"> {notes.get(i.itemId)}</span>
                    )}
                  </Name>
                  <span className="block text-muted">{percent(i.given, i.due)}%&nbsp;given</span>
                </>,
                i.due,
                i.given,
                i.skipped,
                i.notMarked,
              ])}
              foot={['All', t.due, t.given, t.skipped, t.notMarked]}
            />
          </>
        )}
      </Part>

      <Part id="r-skips" title="Skipped doses">
        {data.skips.length === 0 ? (
          <p className="mt-1">None.</p>
        ) : (
          <ul className="mt-2 border-t border-line">
            {data.skips.map((s, i) => (
              <li
                key={i}
                className="break-inside-avoid border-b border-line py-2 [overflow-wrap:anywhere]"
              >
                <span className="font-bold">
                  {reportDate(s.date)}, {formatHHMM(s.hhmm)} · {s.name}
                </span>
                <span className="block">
                  {s.reason ? `“${s.reason}”` : 'No reason given'} · {s.by}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Part>

      {/* FR-921 (review finding 8): which doses, not only how many. */}
      <Part id="r-not-marked" title="Doses not marked">
        {data.notMarked.length === 0 ? (
          <p className="mt-1">None.</p>
        ) : (
          <ul className="mt-2 border-t border-line">
            {data.notMarked.map((n, i) => (
              <li
                key={i}
                className="break-inside-avoid border-b border-line py-2 [overflow-wrap:anywhere]"
              >
                <span className="font-bold">
                  {reportDate(n.date)}, {formatHHMM(n.hhmm)} · {n.name}
                </span>
                {n.doseText && <span className="block">{n.doseText}</span>}
              </li>
            ))}
          </ul>
        )}
      </Part>

      <Part id="r-late" title="Given an hour or more late">
        {data.late.length === 0 ? (
          <p className="mt-1">None.</p>
        ) : (
          <ul className="mt-2 border-t border-line">
            {data.late.map((l, i) => (
              <li
                key={i}
                className="break-inside-avoid border-b border-line py-2 [overflow-wrap:anywhere]"
              >
                <span className="font-bold">
                  {reportDate(l.date)}, {formatHHMM(l.hhmm)} · {l.name}
                </span>
                <span className="block">
                  Given at {formatHHMM(utcToLocal(l.givenAt, zone).hhmm)} ({durationText(l.minutes)}{' '}
                  late) · {l.by}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Part>

      {/* FR-922: what the doses were, and what changed in this range. */}
      <Part id="r-schedule" title="Schedule">
        {data.schedule.length === 0 ? (
          <p className="mt-1">Nothing on the schedule.</p>
        ) : (
          <Table
            caption="Schedule at the end of this range"
            head={['Item', 'Dose', 'Times']}
            rows={data.schedule.map((i) => [
              <Name>{i.name}</Name>,
              i.doseText ?? '—',
              i.asNeeded
                ? `As needed · ${limitsText(i.asNeeded).toLowerCase()}`
                : i.times.map(formatHHMM).join(', '),
            ])}
          />
        )}
        {data.changes.length > 0 && (
          <>
            <h4 className="mt-4 font-bold">Changes in this range</h4>
            <ul className="mt-2 border-t border-line">
              {data.changes.map((c, i) => (
                <li
                  key={i}
                  className="break-inside-avoid border-b border-line py-2 [overflow-wrap:anywhere]"
                >
                  <span className="font-bold">
                    {reportDate(c.date)} · {CHANGE_WORD[c.change]} {c.name}
                  </span>
                  {c.change !== 'stop' && (
                    <span className="block">
                      {[c.doseText, c.times.map(formatHHMM).join(', ')].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </Part>

      <Part id="r-bp" title="Blood pressure">
        {bp.count === 0 ? (
          <p className="mt-1">No readings in this range.</p>
        ) : (
          <>
            <p className="mt-1">
              {bp.count} {bp.count === 1 ? 'reading' : 'readings'} · average {bp.systolic}/
              {bp.diastolic} mmHg
            </p>
            {/* FR-941 (IMP-301): numbers only, no label or band. */}
            <p className="mt-1">Morning (before noon): {bpPartLine(bpParts.morning)}</p>
            <p className="mt-1">Evening (from 5 PM): {bpPartLine(bpParts.evening)}</p>
            <Table
              caption="Blood pressure readings"
              head={['When', 'Top/bottom', 'Pulse']}
              rows={data.bp.map((p) => [
                <>
                  {at(p.takenAt)}
                  {p.note && (
                    <span className="block text-muted [overflow-wrap:anywhere]">“{p.note}”</span>
                  )}
                </>,
                `${p.systolic}/${p.diastolic}`,
                p.pulse ?? '–',
              ])}
            />
          </>
        )}
      </Part>

      <Part id="r-urine" title="Urine per day">
        {data.urine.length === 0 ? (
          <p className="mt-1">No urine entries in this range.</p>
        ) : (
          <>
            <p className="mt-1">{urine}</p>
            <Table
              caption="Urine total per day"
              head={['Day', 'Total', 'Entries']}
              rows={data.urine.map((u) => [
                reportDate(u.date),
                u.date === today ? `${ml(u.totalMl)} so far` : ml(u.totalMl),
                u.entries,
              ])}
            />
          </>
        )}
      </Part>

      {data.custom.map((s, n) => (
        <Part
          key={`${s.itemId}|${s.unit}`}
          id={`r-custom-${n}`}
          title={s.unit ? `${s.name} (${s.unit})` : s.given ? `${s.name} (as needed)` : s.name}
        >
          <p className="mt-1">{seriesLine(s)}</p>
          <Table
            caption={`${s.name} entries`}
            head={['When', s.unit ? 'Value' : 'Entry']}
            rows={s.points.map((p) => [
              <>
                {at(p.takenAt)}
                {p.note && (
                  <span className="block text-muted [overflow-wrap:anywhere]">“{p.note}”</span>
                )}
              </>,
              s.given ? 'Given' : entryText(p.value, s.unit),
            ])}
          />
        </Part>
      ))}
    </article>
  );
}
