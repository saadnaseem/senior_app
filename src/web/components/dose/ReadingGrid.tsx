import type { ReactNode } from 'react';
import { isSugar, type LogItem } from '../../../shared/measurements';
import { Button } from '../Button';
import type { ReadingSheet } from './ReadingSheets';

// Two to a line; one where the text is too large for that (NFR-220): 6.4em holds an 11-letter word
// ("Temperature") in a button, and 40% keeps a wide screen at two.
const GRID = 'mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(6.4em,40%)),1fr))] gap-2';

/** 56px tall (003 FR-254). */
function GridButton({
  wide = false,
  pendingLabel,
  onClick,
  children,
}: {
  wide?: boolean;
  pendingLabel?: string | false;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      small
      variant="ghost"
      className={`min-h-14 w-full px-[min(0.5rem,1.5vw)]! text-center leading-tight hyphens-auto [overflow-wrap:normal] ${wide ? 'col-span-full' : ''}`}
      pendingLabel={pendingLabel}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

// T13b (live QA 4): a name with a long word, or a long name, takes the whole row rather than being
// cut mid-word in half a row.
const isWide = (name: string) => name.length > 22 || name.split(/\s+/).some((w) => w.length > 12);

/** One button per item, opening its entry. */
function ItemButtons({
  items,
  label,
  onOpen,
}: {
  items: LogItem[];
  label: (name: string) => string;
  onOpen: (sheet: ReadingSheet) => void;
}) {
  return items.map((l) => (
    <GridButton
      key={l.itemId}
      wide={isWide(label(l.name))}
      onClick={() => onOpen({ kind: 'value', item: l })}
    >
      <span className="min-w-0 break-words">{label(l.name)}</span>
    </GridButton>
  ));
}

/**
 * One tap to add a reading: "Log a reading" on Today (003 FR-254, FR-282), "Add a reading" on a
 * History day (FR-291).
 */
export function ReadingGrid({
  title,
  logs,
  aside,
  speak,
  sugar,
  onOpen,
}: {
  title: string;
  logs: LogItem[];
  /** Beside the heading: Today's "Add new" (004 FR-346). */
  aside?: ReactNode;
  /** 017 FR-1710: Today's Speak button, over the grid. */
  speak?: ReactNode;
  /** 004 FR-341: Blood sugar while nothing like it is on the chart; Today only. */
  sugar?: { opening: boolean; open: () => void };
  onOpen: (sheet: ReadingSheet) => void;
}) {
  return (
    <section className="mt-5" aria-labelledby="quick-h">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="quick-h" className="text-title font-bold">
          {title}
        </h2>
        {aside}
      </div>
      {speak}
      <div className={GRID}>
        <GridButton onClick={() => onOpen({ kind: 'bp' })}>Blood pressure</GridButton>
        <GridButton onClick={() => onOpen({ kind: 'urine' })}>Urine</GridButton>
        {sugar && !logs.some(isSugar) && (
          <GridButton pendingLabel={sugar.opening && 'Opening…'} onClick={sugar.open}>
            Blood sugar
          </GridButton>
        )}
        {/* Review of FR-282: a medicine (as needed now or before) is never a reading. */}
        <ItemButtons
          items={logs.filter((l) => !l.asNeeded && !l.medicine)}
          label={(name) => name}
          onOpen={onOpen}
        />
      </div>
    </section>
  );
}

/** FR-291: an as-needed medicine given on a past day, added there. */
export function AsNeededGrid({
  logs,
  onOpen,
}: {
  logs: LogItem[];
  onOpen: (sheet: ReadingSheet) => void;
}) {
  const items = logs.filter((l) => l.asNeeded);
  if (!items.length) return null;
  return (
    <section className="mt-5" aria-labelledby="prn-add-h">
      <h2 id="prn-add-h" className="text-title font-bold">
        Add an as-needed dose
      </h2>
      <div className={GRID}>
        <ItemButtons items={items} label={(name) => name} onOpen={onOpen} />
      </div>
    </section>
  );
}
