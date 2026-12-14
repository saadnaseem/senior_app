import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { doseCounts, type DaySummary } from '../../shared/history';
import {
  RANGES,
  axisLabel,
  bpStats,
  dayShare,
  seriesLine,
  seriesStats,
  type CustomSeries,
  doseStats,
  urineStats,
  type Range,
  type TrendsBody,
} from '../../shared/trends';
import { addDays, formatHHMM, localToUtc, utcToLocal } from '../../shared/tz';
import { entryText, formatMl } from '../../shared/measurements';
import { api, messageOf } from '../api';
import { BarChart, RangeChart, TableView } from '../components/Chart';
import { Message } from '../components/Message';
import { Heading, Loading, Screen } from '../components/Screen';
import { shortDate } from '../format';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';

const span = ([a, b]: [string, string]) => (b ? `${a} to ${b}` : a);
const ml = formatMl;

/** FR-801 – FR-808. */
export function Trends() {
  useTitle('Trends');
  const { me } = useSession();
  const zone = me.circle.timeZone;
  const [range, setRange] = useState<Range>(30);
  const [data, setData] = useState<TrendsBody | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<TrendsBody>('GET', `/api/trends?days=${range}`));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [range]);
  useEffect(() => {
    void load();
  }, [load]);

  const xLabels = (d: TrendsBody): [string, string] => [
    shortDate(d.from),
    d.to === d.from ? '' : shortDate(d.to),
  ];

  return (
    <Screen tabs="history">
      <button
        type="button"
        onClick={() => navigate('/history')}
        className="min-h-12 font-bold text-link underline"
      >
        Back to History
      </button>
      <Heading sub={`${me.circle.recipientName}'s numbers over time. They are shown as recorded.`}>
        Trends
      </Heading>
      <div role="group" aria-label="Range" className="mt-4 grid grid-cols-3 gap-2">
        {RANGES.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={range === r}
            onClick={() => setRange(r)}
            className={`min-h-12 rounded-xl border-2 border-accent-text font-bold ${
              range === r ? 'bg-accent text-on-accent' : 'bg-transparent text-accent-text'
            }`}
          >
            {r} days
          </button>
        ))}
      </div>
      {error && <Message tone="error">{error}</Message>}
      <Loading show={!data} error={error} onRetry={() => void load()} shape="chart" />
      {data && data.from !== addDays(data.to, -(range - 1)) && (
        <p className="mt-3 text-muted">The chart started on {shortDate(data.from)}.</p>
      )}

      {data && (
        <>
          <BpSection data={data} zone={zone} xLabels={xLabels(data)} />
          <UrineSection days={data.days} xLabels={xLabels(data)} />
          <DoseSection days={data.days} xLabels={xLabels(data)} />
          {data.custom.map((s, n) => (
            <CustomSection
              key={`${s.itemId}|${s.unit}`}
              n={n}
              series={s}
              data={data}
              zone={zone}
              xLabels={xLabels(data)}
            />
          ))}
        </>
      )}
    </Screen>
  );
}

function Section({
  id,
  title,
  line,
  children,
}: {
  id: string;
  title: string;
  line: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-8" aria-labelledby={id}>
      <h2 id={id} className="text-title font-bold">
        {title}
      </h2>
      <p className="mt-1">{line}</p>
      {children}
    </section>
  );
}

function BpSection({
  data,
  zone,
  xLabels,
}: {
  data: TrendsBody;
  zone: string;
  xLabels: [string, string];
}) {
  const s = bpStats(data.bp);
  const when = (iso: string) => {
    const l = utcToLocal(iso, zone);
    return `${shortDate(l.date)}, ${formatHHMM(l.hhmm)}`;
  };
  const value = (p: TrendsBody['bp'][number]) =>
    `${p.systolic}/${p.diastolic}${p.pulse ? `, pulse ${p.pulse}` : ''}`;
  if (s.count === 0)
    return (
      <Section id="bp-h" title="Blood pressure" line="No readings in this range.">
        {null}
      </Section>
    );
  return (
    <Section
      id="bp-h"
      title="Blood pressure"
      line={`${s.count} ${s.count === 1 ? 'reading' : 'readings'} · average ${s.systolic}/${s.diastolic}${
        s.count > 2 ? ` · median ${s.medianSystolic}/${s.medianDiastolic}` : ''
      }`}
    >
      <p className="text-muted">Each mark runs from the bottom number to the top number.</p>
      <RangeChart
        label={`Blood pressure readings, ${span(xLabels)}`}
        from={localToUtc(data.from, '00:00', zone)}
        to={localToUtc(addDays(data.to, 1), '00:00', zone)}
        xLabels={xLabels}
        items={data.bp.map((p, i) => ({
          key: `${p.takenAt}-${i}`,
          at: Date.parse(p.takenAt),
          lo: p.diastolic,
          hi: p.systolic,
          words: `${when(p.takenAt)}: ${value(p)}`,
        }))}
      />
      <TableView
        caption="Blood pressure readings"
        head={['When', 'Top/bottom', 'Pulse']}
        rows={data.bp.map((p) => [
          when(p.takenAt),
          `${p.systolic}/${p.diastolic}`,
          p.pulse ? String(p.pulse) : '–',
        ])}
      />
    </Section>
  );
}

function UrineSection({ days, xLabels }: { days: DaySummary[]; xLabels: [string, string] }) {
  const s = urineStats(days);
  if (s.days === 0)
    return (
      <Section id="urine-h" title="Urine per day" line="No urine entries in this range.">
        {null}
      </Section>
    );
  return (
    <Section
      id="urine-h"
      title="Urine per day"
      line={`Average ${ml(s.averageMl)} a day, over the ${s.days} ${s.days === 1 ? 'day' : 'days'} with entries${
        s.days > 2 ? ` · median ${ml(s.medianMl)}` : ''
      }`}
    >
      <BarChart
        label={`Urine total per day, ${span(xLabels)}`}
        format={axisLabel}
        xLabels={xLabels}
        items={days.map((d) => ({
          key: d.date,
          value: d.urineTotalMl || null,
          words: `${shortDate(d.date)}: ${d.urineTotalMl ? ml(d.urineTotalMl) : 'nothing recorded'}`,
        }))}
      />
      <TableView
        caption="Urine total per day"
        head={['Day', 'Total']}
        rows={days.map((d) => [shortDate(d.date), d.urineTotalMl ? ml(d.urineTotalMl) : '–'])}
      />
    </Section>
  );
}

function DoseSection({ days, xLabels }: { days: DaySummary[]; xLabels: [string, string] }) {
  const s = doseStats(days);
  if (s.due === 0)
    return (
      <Section id="doses-h" title="Doses given" line="No doses were due in this range.">
        {null}
      </Section>
    );
  const words = (d: DaySummary) => {
    const { due, open } = doseCounts(d); // 008 FR-723: the same count as History
    const still = open ? `, ${open} still to do` : '';
    if (!due) return `${shortDate(d.date)}: no doses due${still}`;
    const extra = [
      d.skipped ? `${d.skipped} skipped` : '',
      d.notMarked ? `${d.notMarked} not marked` : '',
    ]
      .filter(Boolean)
      .join(', ');
    return `${shortDate(d.date)}: ${d.given} of ${due} given${extra ? ` (${extra})` : ''}${still}`;
  };
  return (
    <Section
      id="doses-h"
      title="Doses given"
      line={`Of ${s.due} ${s.due === 1 ? 'dose' : 'doses'} due so far: ${s.given} given (${s.percent}%) · ${s.skipped} skipped · ${s.notMarked} not marked`}
    >
      <BarChart
        label={`Share of doses given per day, ${span(xLabels)}`}
        max={100}
        format={(v) => `${v}%`}
        xLabels={xLabels}
        items={days.map((d) => {
          const share = dayShare(d);
          return {
            key: d.date,
            value: share === null ? null : Math.round(share * 100),
            words: words(d),
          };
        })}
      />
      <TableView
        caption="Doses given per day"
        head={['Day', 'Given', 'Skipped', 'Not marked']}
        rows={days.map((d) => [
          shortDate(d.date),
          String(d.given),
          String(d.skipped),
          String(d.notMarked),
        ])}
      />
    </Section>
  );
}

/** 012 FR-1108: one chart per "Other" item with a unit; a count for ones that are just done. */
function CustomSection({
  n,
  series: s,
  data,
  zone,
  xLabels,
}: {
  n: number;
  series: CustomSeries;
  data: TrendsBody;
  zone: string;
  xLabels: [string, string];
}) {
  const when = (iso: string) => {
    const l = utcToLocal(iso, zone);
    return `${shortDate(l.date)}, ${formatHHMM(l.hhmm)}`;
  };
  const st = seriesStats(s);
  const numbered = s.points.filter((p) => p.value !== null);
  const title = s.unit ? `${s.name} (${s.unit})` : s.name;
  const spread = (st.high ?? 0) - (st.low ?? 0);
  return (
    <Section id={`custom-h-${n}`} title={title} line={seriesLine(s)}>
      {numbered.length > 0 && (
        <RangeChart
          label={`${title}, ${span(xLabels)}`}
          from={localToUtc(data.from, '00:00', zone)}
          to={localToUtc(addDays(data.to, 1), '00:00', zone)}
          xLabels={xLabels}
          pad={Math.max(spread * 0.2, Math.abs(st.high ?? 0) * 0.05, 0.5)}
          items={numbered.map((p, i) => ({
            key: `${p.takenAt}-${i}`,
            at: Date.parse(p.takenAt),
            lo: p.value!,
            hi: p.value!,
            words: `${when(p.takenAt)}: ${s.given ? 'Given' : entryText(p.value, s.unit)}`,
          }))}
        />
      )}
      <TableView
        caption={`${s.name} entries`}
        head={['When', s.unit ? 'Value' : 'Entry', 'Note']}
        rows={s.points.map((p) => [
          when(p.takenAt),
          s.given ? 'Given' : entryText(p.value, s.unit),
          p.note ?? '–',
        ])}
      />
    </Section>
  );
}
