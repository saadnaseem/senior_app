// 009-trends: a small hand-built SVG chart kit (NFR-803). Ink marks only (D-019).
import { useState, type ReactNode } from 'react';
import { axisLabels, niceTicks, rangeFloor } from '../../shared/trends';

const W = 340;
const H = 200;
const RIGHT = 8;
const TOP = 12;

/**
 * Labels use the body size (≥ 18px, NFR-004), which grows with the phone's text size (001
 * FR-050); the viewBox renders about 1:1 on a phone. FR-840: the left margin fits the longest
 * axis label, so labels never run into the plot or off the edge.
 */
function layout(labels: string[]) {
  const rootPx =
    typeof document === 'undefined'
      ? 16
      : parseFloat(getComputedStyle(document.documentElement).getPropertyValue('font-size')) || 16;
  const em = 1.125 * rootPx;
  const chars = Math.max(1, ...labels.map((l) => l.length));
  const left = Math.ceil(chars * 0.62 * em + 12);
  const bottom = Math.ceil(em * 1.2 + 12);
  return { left, bottom, plotW: W - left - RIGHT, plotH: H - TOP - bottom };
}
type Layout = ReturnType<typeof layout>;

/** A column with a 4px rounded data end and a square baseline. */
function barPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function Frame({
  label,
  ticks,
  y,
  labels,
  xLabels,
  box,
  children,
}: {
  label: string;
  ticks: number[];
  y: (v: number) => number;
  labels: string[];
  xLabels: [string, string];
  box: Layout;
  children: ReactNode;
}) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 block w-full" role="img" aria-label={label}>
      {ticks.map((t, i) => (
        <g key={t}>
          <line
            x1={box.left}
            x2={W - RIGHT}
            y1={y(t)}
            y2={y(t)}
            className="stroke-line"
            strokeWidth={1}
          />
          <text
            x={box.left - 6}
            y={y(t)}
            dy="0.35em"
            textAnchor="end"
            className="fill-muted text-body tabular-nums"
          >
            {labels[i]}
          </text>
        </g>
      ))}
      {children}
      <text x={box.left} y={H - 6} className="fill-muted text-body">
        {xLabels[0]}
      </text>
      <text x={W - RIGHT} y={H - 6} textAnchor="end" className="fill-muted text-body">
        {xLabels[1]}
      </text>
    </svg>
  );
}

function Readout({ text }: { text: string | null }) {
  return (
    <p className="mt-3 min-h-[1.4em] font-bold" aria-live="polite">
      {text ?? <span className="font-normal text-muted">Tap the chart to read a value.</span>}
    </p>
  );
}

export interface BarItem {
  key: string;
  value: number | null;
  /** Words for the readout and table, e.g. "Sun 6 Dec: 1,450 mL". */
  words: string;
}

/** FR-803, FR-804: one bar per slot, from a zero baseline. */
export function BarChart({
  label,
  items,
  max,
  format,
  xLabels,
}: {
  label: string;
  items: BarItem[];
  max?: number;
  format: (v: number) => string;
  xLabels: [string, string];
}) {
  const [sel, setSel] = useState<number | null>(null);
  const top = max ?? Math.max(1, ...items.map((i) => i.value ?? 0));
  const ticks = niceTicks(0, top, 3);
  const yMax = ticks.at(-1)!;
  const labels = ticks.map(format);
  const box = layout(labels);
  const y = (v: number) => TOP + box.plotH - (v / yMax) * box.plotH;
  const slot = box.plotW / items.length;
  const gap = Math.min(2, slot * 0.3);
  const w = Math.min(24, slot - gap);
  return (
    <>
      <Readout text={sel === null ? null : items[sel]!.words} />
      <Frame label={label} ticks={ticks} y={y} labels={labels} xLabels={xLabels} box={box}>
        {sel !== null && (
          <rect
            x={box.left + sel * slot}
            y={TOP}
            width={slot}
            height={box.plotH}
            className="fill-line"
            opacity={0.5}
          />
        )}
        {items.map((it, i) => {
          const v = it.value;
          if (v === null || v <= 0) return null;
          const x = box.left + i * slot + (slot - w) / 2;
          return <path key={it.key} d={barPath(x, y(v), w, y(0) - y(v))} className="fill-ink" />;
        })}
        {items.map((it, i) => (
          <rect
            key={`hit-${it.key}`}
            x={box.left + i * slot}
            y={0}
            width={slot}
            height={H - box.bottom}
            fill="transparent"
            onClick={() => setSel(i === sel ? null : i)}
            data-testid="chart-slot"
          />
        ))}
      </Frame>
    </>
  );
}

export interface RangeItem {
  key: string;
  at: number;
  lo: number;
  hi: number;
  words: string;
}

/** FR-802: one mark per reading from the bottom number to the top number. */
export function RangeChart({
  label,
  items,
  from,
  to,
  xLabels,
  pad = 10,
}: {
  label: string;
  items: RangeItem[];
  from: number;
  to: number;
  xLabels: [string, string];
  /** Space above and below the data, in its own units. */
  pad?: number;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const min = Math.min(...items.map((i) => i.lo));
  const max = Math.max(...items.map((i) => i.hi));
  const lo = rangeFloor(min, max, pad); // 009 FR-841
  const hi = max + pad;
  const ticks = niceTicks(lo, hi, 4);
  const [t0, t1] = [ticks[0]!, ticks.at(-1)!];
  const labels = axisLabels(ticks);
  const box = layout(labels);
  const y = (v: number) => TOP + box.plotH - ((v - t0) / (t1 - t0)) * box.plotH;
  const x = (at: number) => box.left + ((at - from) / (to - from)) * box.plotW;
  const hitW = Math.max(16, Math.min(32, box.plotW / Math.max(1, items.length)));
  return (
    <>
      <Readout text={sel === null ? null : items[sel]!.words} />
      <Frame label={label} ticks={ticks} y={y} labels={labels} xLabels={xLabels} box={box}>
        {items.map((it, i) => {
          const cx = x(it.at);
          return (
            <g key={it.key} opacity={sel === null || sel === i ? 1 : 0.35}>
              <line
                x1={cx}
                x2={cx}
                y1={y(it.hi)}
                y2={y(it.lo)}
                className="stroke-ink"
                strokeWidth={3}
                strokeLinecap="round"
              />
              {(it.hi === it.lo ? [it.hi] : [it.hi, it.lo]).map((v) => (
                <circle
                  key={v}
                  cx={cx}
                  cy={y(v)}
                  r={4.5}
                  className="fill-ink stroke-paper"
                  strokeWidth={2}
                />
              ))}
            </g>
          );
        })}
        {items.map((it, i) => (
          <rect
            key={`hit-${it.key}`}
            x={x(it.at) - hitW / 2}
            y={0}
            width={hitW}
            height={H - box.bottom}
            fill="transparent"
            onClick={() => setSel(i === sel ? null : i)}
            data-testid="chart-slot"
          />
        ))}
      </Frame>
    </>
  );
}

/** FR-806. */
export function TableView({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: string[];
  rows: string[][];
}) {
  // FR-842: a ghost-button look that says what it will do next.
  const [open, setOpen] = useState(false);
  return (
    <details className="mt-2" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary
        aria-expanded={open}
        className="inline-flex min-h-12 cursor-pointer list-none items-center justify-center rounded-xl border-2 border-accent-text bg-transparent px-4 font-bold text-accent-text [&::-webkit-details-marker]:hidden"
      >
        {open ? 'Hide table' : 'Show as table'}
      </summary>
      <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label={caption}>
        <table className="w-full text-left">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b-2 border-ink">
              {head.map((h) => (
                <th key={h} scope="col" className="py-2 pr-3 font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-line">
                {r.map((cell, j) => (
                  <td key={j} className={`py-2 pr-3 ${j > 0 ? 'tabular-nums' : ''}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
