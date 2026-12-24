// Backlog 2026-12-10: the independent review's remaining notes (005 FR-413).
import { describe, expect, it } from 'vitest';
import { alertText, groupText } from '../../src/shared/alerts';

const d = { name: 'Insulin', hhmm: '08:00', doseText: null, usualBy: null };
const p = { name: 'Pills', hhmm: '08:00', doseText: null, usualBy: null };

describe('CK-413 the 2-hour alert says it is the last', () => {
  it('FR-413: one dose at 120 min reads "Last alert", at 105 min "Still not marked"', () => {
    expect(alertText(d, 'still', 120, 'Dad')).toEqual({
      title: 'Last alert: Insulin 8:00 AM still not marked',
      body: 'Dad: Insulin 8:00 AM is 2 hours late and still not marked. This is the last alert. It stays on the chart until someone marks it.',
      urgent: true,
    });
    expect(alertText(d, 'still', 105, 'Dad').title).toBe('Still not marked: Insulin 8:00 AM');
  });
  it('FR-413: a combined alert at 120 min names each dose and says it is the last', () => {
    expect(groupText([d, p], 'still', 121, 'Dad')).toEqual({
      title: 'Last alert: 2 doses at 8:00 AM still not marked',
      body: 'Dad: 2 doses at 8:00 AM are 2 hours late and still not marked: Insulin, Pills. This is the last alert. They stay on the chart until someone marks them.',
      urgent: true,
    });
  });
  it('FR-413: a snooze-over at or after 2 hours says it is the last alert', () => {
    expect(alertText(d, 'snooze-over', 120, 'Dad', 'Ayesha')).toEqual({
      title: 'Last alert: Insulin 8:00 AM still not marked',
      body: 'Dad: Insulin 8:00 AM is still not marked (Ayesha snoozed it). This is the last alert. It stays on the chart until someone marks it.',
      urgent: true,
    });
    expect(alertText(d, 'snooze-over', 119, 'Dad', 'Ayesha')).toEqual({
      title: 'Snooze over: Insulin 8:00 AM',
      body: 'Dad: Insulin 8:00 AM is still not marked (Ayesha snoozed it).',
      urgent: true,
    });
  });
});
