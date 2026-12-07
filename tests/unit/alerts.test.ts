import { describe, expect, it } from 'vitest';
import { alertText, decideAlert } from '../../src/shared/alerts';

const AT = Date.parse('2026-12-06T15:00:00Z'); // 20:00 in Karachi
const MIN = 60_000;
const none = new Set<string>();

describe('CK-51 reminder and escalation rules', () => {
  it('FR-401: nothing before the time; reminder at the time', () => {
    expect(decideAlert(AT, AT - MIN, null, none)).toBeNull();
    expect(decideAlert(AT, AT, null, none)).toEqual({
      keys: ['s0'],
      kind: 'reminder',
      minutesLate: 0,
    });
    expect(decideAlert(AT, AT + 5 * MIN, null, new Set(['s0']))).toBeNull();
  });

  it('FR-402: family alert at 30 min, then every 15 min until 2 h', () => {
    expect(decideAlert(AT, AT + 30 * MIN, null, new Set(['s0']))).toMatchObject({
      keys: ['s1'],
      kind: 'overdue',
    });
    expect(decideAlert(AT, AT + 45 * MIN, null, new Set(['s0', 's1']))).toMatchObject({
      keys: ['s2'],
      kind: 'still',
      minutesLate: 45,
    });
    expect(decideAlert(AT, AT + 120 * MIN, null, new Set(['s0', 's1']))).toMatchObject({
      keys: ['s7'],
    });
    expect(decideAlert(AT, AT + 150 * MIN, null, new Set(['s7']))).toBeNull();
  });

  it('FR-403: after downtime only the latest stage is sent, not a backlog', () => {
    expect(decideAlert(AT, AT + 62 * MIN, null, none)).toMatchObject({ keys: ['s3'] });
  });

  it('FR-406: snooze silences until it ends, then rings once', () => {
    const until = AT + 40 * MIN;
    const sent = new Set(['s0', 's1']);
    expect(decideAlert(AT, AT + 39 * MIN, until, sent)).toBeNull();
    expect(decideAlert(AT, AT + 40 * MIN, until, sent)).toEqual({
      keys: [`z${until}`, 's1'],
      kind: 'snooze-over',
      minutesLate: 40,
    });
    expect(decideAlert(AT, AT + 41 * MIN, until, new Set([...sent, `z${until}`]))).toBeNull();
    expect(decideAlert(AT, AT + 45 * MIN, until, new Set([...sent, `z${until}`]))).toMatchObject({
      keys: ['s2'],
    });
  });

  it('alert words name the dose and nothing else', () => {
    const d = { name: 'Insulin', hhmm: '20:00', doseText: '10 units', usualBy: 'Mom' };
    expect(alertText(d, 'reminder', 0, 'Dad').body).toBe(
      'Dad: Insulin 8:00 PM is due now. 10 units Usually Mom.',
    );
    expect(alertText(d, 'overdue', 30, 'Dad')).toMatchObject({
      title: 'Insulin 8:00 PM is overdue',
      urgent: true,
    });
    expect(alertText(d, 'snooze-over', 40, 'Dad', 'Ayesha').body).toBe(
      'Dad: Insulin 8:00 PM is still not marked (Ayesha snoozed it).',
    );
  });
});
