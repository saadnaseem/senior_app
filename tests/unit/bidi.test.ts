import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { isolate } from '../../src/shared/bidi';
import type { LogEntry } from '../../src/shared/history';
import { band, type Dose } from '../../src/shared/today';
import { DoseRow } from '../../src/web/components/dose/DoseRow';
import { changeText, logText } from '../../src/web/format';

// An Urdu member ("Ayesha") and item ("insulin"): right-to-left names beside left-to-right times.
const AYESHA = 'عائشہ';
const INSULIN = 'انسولین';
const FSI = '\u2068';
const PDI = '\u2069';

const dose = (over: Partial<Dose> = {}): Dose => ({
  itemId: 'i1',
  kind: 'insulin',
  name: INSULIN,
  doseText: null,
  usualBy: null,
  hhmm: '08:00',
  at: '2026-12-06T03:00:00Z',
  state: 'due',
  record: null,
  ...over,
});

describe('CK-070 right-to-left names beside times (IMP-193)', () => {
  it('FR-070: an Urdu, Arabic or Hebrew name is isolated; other names are unchanged', () => {
    expect(isolate(AYESHA)).toBe(`${FSI}${AYESHA}${PDI}`);
    expect(isolate('أحمد')).toBe(`${FSI}أحمد${PDI}`);
    expect(isolate('דוד')).toBe(`${FSI}דוד${PDI}`);
    expect(isolate(`Dr ${AYESHA}`)).toBe(`${FSI}Dr ${AYESHA}${PDI}`);
    for (const plain of ['Ayesha', 'Zoë', '李雷', 'Insulin 2', '']) {
      expect(isolate(plain)).toBe(plain);
    }
  });

  it('FR-070: the band, a log line and a schedule change keep an Urdu item name apart from its time', () => {
    expect(band([dose()]).headline).toBe(`Due now: ${FSI}${INSULIN}${PDI} 8:00 AM`);
    const entry = {
      kind: 'dose',
      action: 'given',
      name: INSULIN,
      hhmm: '08:00',
      givenAt: '2026-12-06T03:05:00Z',
      reason: null,
      reading: null,
    } as LogEntry;
    expect(logText(entry, 'Asia/Karachi')).toBe(
      `Marked ${FSI}${INSULIN}${PDI} 8:00 AM given at 8:05 AM`,
    );
    expect(
      changeText('edit', INSULIN, [{ field: 'times', before: ['08:00'], after: ['09:00'] }]),
    ).toBe(`changed ${FSI}${INSULIN}${PDI}: times 8:00 AM → 9:00 AM`);
    // A Latin name reads exactly as before.
    expect(band([dose({ name: 'Insulin' })]).headline).toBe('Due now: Insulin 8:00 AM');
  });

  it('FR-070: on a dose row an Urdu member name is in <bdi>, so "· 8:05 AM" stays after it', () => {
    const noop = () => {};
    const html = renderToStaticMarkup(
      createElement(DoseRow, {
        dose: dose({
          state: 'given',
          record: {
            status: 'given',
            by: AYESHA,
            at: '2026-12-06T03:05:00Z',
            givenAt: '2026-12-06T03:05:00Z',
            reason: null,
            reading: null,
          } as Dose['record'],
        }),
        zone: 'Asia/Karachi',
        busy: false,
        now: Date.parse('2026-12-06T03:10:00Z'),
        onGiven: noop,
        onReading: noop,
        onSkip: noop,
        onUndo: noop,
        onChangeTime: noop,
      }),
    );
    expect(html).toContain(`<bdi>${AYESHA}</bdi> · 8:05 AM`);
    // The buttons' names (text, not markup) carry the isolate marks.
    expect(html).toContain(`aria-label="Undo ${FSI}${INSULIN}${PDI} 8:00 AM"`);
  });
});
