// 014 (D-034): what an AI assistant reads and is told. Pure; used by the MCP server.
import type { LogItem, Measurement } from './measurements';
import { canGiveAll, isHighAlert, type Dose } from './today';
import { formatHHMM, utcToLocal } from './tz';

export interface AgentDose {
  name: string;
  doseText: string | null;
  kind: string;
  /** Dad's local time, "08:00". */
  time: string;
  status: 'later' | 'due' | 'overdue' | 'given' | 'skipped';
  by?: string;
  /** Dad's local time it was given, "08:05". */
  givenAt?: string;
  /** 003 FR-276: can be marked as part of a time or a period (014 FR-1414). */
  canMarkInGroup: boolean;
  highAlert: boolean;
  /** 012: needs a number when marked. */
  unit?: string;
}

export interface AgentReading {
  time: string;
  by: string;
  value: string;
  note?: string;
}

export interface AgentDay {
  recipient: string;
  timeZone: string;
  date: string;
  /** Dad's local time now, "09:42". */
  localTimeNow: string;
  doses: AgentDose[];
  bp: AgentReading[];
  urine: AgentReading[];
  urineTotalMl: number;
  other: { name: string; unit: string | null; asNeeded: boolean; entries: AgentReading[] }[];
}

function local(instant: string, zone: string): string {
  return utcToLocal(instant, zone).hhmm;
}

function reading(m: Measurement, zone: string, value: string): AgentReading {
  return { time: local(m.takenAt, zone), by: m.by, value, ...(m.note ? { note: m.note } : {}) };
}

/** 014 FR-1411. */
export function agentDay(input: {
  recipient: string;
  zone: string;
  date: string;
  now: number;
  doses: Dose[];
  bp: Measurement[];
  urine: Measurement[];
  urineTotalMl: number;
  logs: LogItem[];
}): AgentDay {
  const { zone } = input;
  return {
    recipient: input.recipient,
    timeZone: zone,
    date: input.date,
    localTimeNow: local(new Date(input.now).toISOString(), zone),
    doses: input.doses.map((d) => ({
      name: d.name,
      doseText: d.doseText,
      kind: d.exercise ? 'exercise' : d.kind === 'custom' ? 'other' : d.kind,
      time: d.hhmm,
      status: d.state,
      ...(d.record ? { by: d.record.by } : {}),
      ...(d.record?.givenAt ? { givenAt: local(d.record.givenAt, zone) } : {}),
      canMarkInGroup: canGiveAll(d),
      highAlert: isHighAlert(d),
      ...(d.unit ? { unit: d.unit } : {}),
    })),
    bp: input.bp.map((m) =>
      reading(m, zone, `${m.systolic}/${m.diastolic}${m.pulse ? ` pulse ${m.pulse}` : ''}`),
    ),
    urine: input.urine.map((m) => reading(m, zone, `${m.volumeMl} ml`)),
    urineTotalMl: input.urineTotalMl,
    other: input.logs.map((l) => ({
      name: l.name,
      unit: l.unit,
      asNeeded: !!l.asNeeded,
      entries: l.entries.map((m) =>
        reading(m, zone, m.value == null ? 'done' : `${m.value}${l.unit ? ` ${l.unit}` : ''}`),
      ),
    })),
  };
}

/** 014 FR-1430: the one plain line for the member. */
export function agentDaySummary(day: AgentDay): string {
  const open = day.doses.filter((d) => d.status === 'due' || d.status === 'overdue');
  const done = day.doses.filter((d) => d.status === 'given' || d.status === 'skipped').length;
  const parts = [
    `${day.recipient}, ${day.date}, ${formatHHMM(day.localTimeNow)} his time (${day.timeZone}).`,
    `${done} of ${day.doses.length} doses marked.`,
    open.length
      ? `Waiting: ${open.map((d) => `${d.name} ${formatHHMM(d.time)}`).join(', ')}.`
      : 'Nothing due now.',
    `Urine today ${day.urineTotalMl} ml.`,
  ];
  return parts.join(' ');
}
