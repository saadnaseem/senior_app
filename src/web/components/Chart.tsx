// 009-trends: a small hand-built SVG chart kit (NFR-803). Ink marks only (D-019).
import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { axisLabels, dateTicks, niceTicks, rangeFloor, spreadMarks } from '../../shared/trends';
import { monthDay } from '../format';
import { Button } from './Button';

// The size drawn before the chart is measured, and the least height.
const W0 = 340;
const H0 = 200;
const RIGHT = 16; // FR-844
const MARK_GAP = 8; // FR-844: the least space between two marks
const MARK_R = 5.5; // a mark's dot with its outline
const TOP = 12;

/**
 * 009 FR-849 (IMP-195): the chart is drawn at the width it has on the page, one unit to a pixel,
 * so its labels stay at the body size on every screen (they were about 15px on a 320px phone and
 * 30px on a tablet). It keeps its shape, and is never under 200px tall.
 */
function useChartSize(): [RefObject<HTMLDivElement | null>, { W: number; H: number }] {
  const ref = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(W0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w > 0) setW(w);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  return [ref, { W, H: Math.max(H0, Math.round((W * H0) / W0)) }];
}

/**
 * Labels use the body size (≥ 18px, NFR-004), which grows with the phone's text size (001
 * FR-050). FR-840: the left margin fits the longest axis label, so labels never run into the
 * plot or off the edge.
 */
function layout(labels: string[], { W, H }: { W: number; H: number }) {
  const rootPx =
    typeof document === 'undefined'
      ? 16
      : parseFloat(getComputedStyle(document.documentElement).getPropertyValue('font-size')) || 16;
  const em = 1.125 * rootPx;
  const chars = Math.max(1, ...labels.map((l) => l.length));
  const left = Math.ceil(chars * 0.62 * em + 12);
  const bottom = Math.ceil(em * 1.2 + 12);
  // FR-845: the widest date ("Dec 28") and a space.
  const dateW = Math.ceil(em * 3.4);
  return { W, H, left, bottom, dateW, plotW: W - left - RIGHT, plotH: H - TOP - bottom };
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
  dates,
  box,
  children,
}: {
  label: string;
  ticks: number[];
  y: (v: number) => number;
  labels: string[];
  /** Every care date on the x axis, in order. */
  dates: string[];
  box: Layout;
  children: ReactNode;
}) {
  const { W, H } = box;
  const centre = (i: number) => box.left + ((i + 0.5) / dates.length) * box.plotW;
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
      {dateTicks(dates.length, centre, box.dateW, W).map((i) => (
        <text
          key={dates[i]}
          x={centre(i)}
          y={H - 6}
          textAnchor="middle"
          className="fill-muted text-body"
          data-testid="chart-date"
        >
          {monthDay(dates[i]!)}
        </text>
      ))}
    </svg>
  );
}

/**
 * FR-805, FR-846 (IMP-192): the picked value in words above the chart. A bar can be 3px wide, so
 * once one is picked Previous and Next step from it; the arrow keys do the same.
 */
function Picker({
  label,
  words,
  sel,
  onPick,
  sized,
  children,
}: {
  label: string;
  words: string[];
  sel: number | null;
  onPick: (i: number) => void;
  /** FR-849: the box whose width the chart is drawn at. */
  sized: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const last = words.length - 1;
  const [focused, setFocused] = useState(false);
  const step = (by: 1 | -1) =>
    onPick(sel === null ? (by > 0 ? 0 : last) : Math.min(last, Math.max(0, sel + by)));
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') step(1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') step(-1);
    else if (e.key === 'Home') onPick(0);
    else if (e.key === 'End') onPick(last);
    else return;
    e.preventDefault();
  };
  const text = sel === null ? null : words[sel]!;
  return (
    <>
      {/* The slider says its own value, so the line stays quiet while the keys are used. */}
      <p
        className="mt-3 min-h-[1.4em] font-bold"
        aria-live={focused ? 'off' : 'polite'}
        data-testid="chart-readout"
      >
        {text ?? <span className="font-normal text-muted">Tap the chart to read a value.</span>}
      </p>
      <div className="relative" ref={sized}>
        {children}
        {/* Over the chart for the keyboard and its focus ring; taps go through to the bars. */}
        <div
          role="slider"
          tabIndex={0}
          aria-label={`Read a value: ${label}`}
          aria-valuemin={1}
          aria-valuemax={words.length}
          aria-valuenow={(sel ?? last) + 1}
          aria-valuetext={text ?? 'Nothing picked'}
          onKeyDown={onKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          className="pointer-events-none absolute inset-0 rounded-lg"
        />
      </div>
      {sel !== null && (
        <div className="mt-3 grid grid-cols-2 gap-3" role="group" aria-label={`Step: ${label}`}>
          <Button small variant="ghost" disabled={sel === 0} onClick={() => step(-1)}>
            Previous
          </Button>
          <Button small variant="ghost" disabled={sel === last} onClick={() => step(1)}>
            Next
          </Button>
        </div>
      )}
    </>
  );
}

export interface BarItem {
  key: string;
  value: number | null;
  /** Words for the readout and table, e.g. "Sun, Dec 6: 1,450 mL". */
  words: string;
}

/** FR-803, FR-804: one bar per slot, from a zero baseline. */
export function BarChart({
  label,
  items,
  max,
  format,
  dates,
}: {
  label: string;
  items: BarItem[];
  max?: number;
  format: (v: number) => string;
  dates: string[];
}) {
  const [sel, setSel] = useState<number | null>(null);
  const [sized, size] = useChartSize();
  const top = max ?? Math.max(1, ...items.map((i) => i.value ?? 0));
  const ticks = niceTicks(0, top, 3);
  const yMax = ticks.at(-1)!;
  const labels = ticks.map(format);
  const box = layout(labels, size);
  const y = (v: number) => TOP + box.plotH - (v / yMax) * box.plotH;
  const slot = box.plotW / items.length;
  const gap = Math.min(2, slot * 0.3);
  const w = Math.min(24, slot - gap);
  return (
    <Picker label={label} words={items.map((i) => i.words)} sel={sel} onPick={setSel} sized={sized}>
      <Frame label={label} ticks={ticks} y={y} labels={labels} dates={dates} box={box}>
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
          return (
            <path
              key={it.key}
              d={barPath(x, y(v), w, y(0) - y(v))}
              className="fill-ink"
              opacity={sel === null || sel === i ? 1 : 0.35}
            />
          );
        })}
        {items.map((it, i) => (
          <rect
            key={`hit-${it.key}`}
            x={box.left + i * slot}
            y={0}
            width={slot}
            height={box.H - box.bottom}
            fill="transparent"
            onClick={() => setSel(i === sel ? null : i)}
            data-testid="chart-slot"
          />
        ))}
      </Frame>
    </Picker>
  );
}

/** In time order. */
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
  dates,
  pad = 10,
}: {
  label: string;
  items: RangeItem[];
  from: number;
  to: number;
  dates: string[];
  /** Space above and below the data, in its own units. */
  pad?: number;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const [sized, size] = useChartSize();
  const min = Math.min(...items.map((i) => i.lo));
  const max = Math.max(...items.map((i) => i.hi));
  const lo = rangeFloor(min, max, pad); // 009 FR-841
  const hi = max + pad;
  const ticks = niceTicks(lo, hi, 4);
  const [t0, t1] = [ticks[0]!, ticks.at(-1)!];
  const labels = axisLabels(ticks);
  const box = layout(labels, size);
  const y = (v: number) => TOP + box.plotH - ((v - t0) / (t1 - t0)) * box.plotH;
  // FR-844 (IMP-269): marks close in time are moved apart; a tap picks the nearest one.
  const right = box.W - RIGHT;
  const xs = spreadMarks(
    items.map((it) => box.left + ((it.at - from) / (to - from)) * box.plotW),
    box.left + MARK_R,
    right,
    MARK_GAP,
  );
  const edges = [box.left, ...xs.slice(1).map((x, i) => (x + xs[i]!) / 2), right + MARK_R];
  return (
    <Picker label={label} words={items.map((i) => i.words)} sel={sel} onPick={setSel} sized={sized}>
      <Frame label={label} ticks={ticks} y={y} labels={labels} dates={dates} box={box}>
        {items.map((it, i) => {
          const cx = xs[i]!;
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
            x={edges[i]}
            y={0}
            width={edges[i + 1]! - edges[i]!}
            height={box.H - box.bottom}
            fill="transparent"
            onClick={() => setSel(i === sel ? null : i)}
            data-testid="chart-slot"
          />
        ))}
      </Frame>
    </Picker>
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
        <span className="sr-only">: {caption}</span>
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
