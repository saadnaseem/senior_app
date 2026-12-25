import type { EmergencyInfo } from './emergency';
import type { AsNeededLimits } from './asNeeded';
import type { LogItem, Measurement } from './measurements';
import type { FieldChange, ItemKind } from './schedule';
import type { Band, Dose } from './today';

export interface MemberSummary {
  id: string;
  name: string;
}

export interface Member extends MemberSummary {
  isAdmin: boolean;
  lastSeenAt: string | null;
}

export interface Me {
  member: { id: string; name: string; isAdmin: boolean };
  /** startDate: the care date the chart started (010 report range). */
  circle: {
    recipientName: string;
    timeZone: string;
    startDate: string;
    /** 017 FR-1701: whether Speak is on; `company` turns speech into text, null = not set up. */
    speech: { on: boolean; company: string | null };
    /** 019 FR-1901: whether Companion is on; `company` hears it, null = not set up. */
    companion: { on: boolean; company: string | null };
    /** 004 FR-352: the urine sheet's four quick amounts (mL). */
    urineAmounts: number[];
  };
  /** Server time when this was sent (010 FR-915: screens use Dad's clock, not the phone's). */
  now: string;
  /** 014 FR-1435: only where AI assistants can be connected at all. */
  assistants?: true;
  /** 018: only where Google sign-in is on. `email`: this member's linked account, or null. */
  google?: { email: string | null; linkedAdmins: number };
}

/** 001 FR-057: a name on the join list, and whether this phone has been used by them. */
export interface JoinMember extends MemberSummary {
  isAdmin: boolean;
  onThisPhone: boolean;
}

/** 001 FR-058: a request to let a phone in, as the waiting phone and admins see it. */
export interface JoinRequest {
  id: string;
  memberId: string;
  memberName: string;
  createdAt: string;
  /** FR-069: "iPhone", "Android phone", "Computer"; null when unknown. */
  device: string | null;
}

export interface PinOk {
  recipientName: string;
  members: JoinMember[];
  joinTicket: string;
  /** 018 FR-1840: an admin gets back in with Google; the setup code no longer does it. */
  googleInstead?: true;
}

export interface ScheduleItem {
  id: string;
  version: number;
  kind: ItemKind;
  /** 002 FR-136. */
  exercise: boolean;
  name: string;
  doseText: string | null;
  usualBy: string | null;
  unit: string | null;
  /** 012 FR-1112. */
  range: [number | null, number | null] | null;
  /** 013 FR-1301: an as-needed medicine's limits; null for every other item. */
  asNeeded: AsNeededLimits | null;
  /** 002 FR-147: the High-alert tick; null = nobody set it, the kind and name decide. */
  highAlert: boolean | null;
  times: string[];
  /** Set when the latest change starts later than now (FR-110 "Start tomorrow"). */
  startsAt: string | null;
  /** The times in force right now (differs from `times` only when startsAt is set). */
  todayTimes: string[];
}

export interface Schedule {
  timeZone: string;
  items: ScheduleItem[];
}

export interface ScheduleChange {
  at: string;
  memberName: string;
  itemName: string;
  kind: ItemKind;
  change: 'add' | 'edit' | 'stop';
  fields: FieldChange[];
}

export interface TodayBody {
  date: string;
  timeZone: string;
  now: string;
  doses: Dose[];
  /** 003 FR-217: yesterday's doses still inside the 2-hour alert window. */
  yesterday?: { date: string; doses: Dose[] } | null;
  band: Band;
  /** 005 NFR-403 (IMP-239): minutes since the last finished reminder sweep; null = none yet. */
  sweepAgeMin: number | null;
  bp: Measurement[];
  urine: Measurement[];
  urineTotalMl: number;
  /** 004 FR-352: the urine sheet's four quick amounts (mL). */
  urineAmounts: number[];
  /** 012 FR-1103: custom items logged any time, with today's entries. */
  logs: LogItem[];
}

/** 003 FR-276: what Give all did: each dose after, and those someone else had marked meanwhile. */
export interface GiveAllResult {
  doses: Dose[];
  alreadyMarked: {
    itemId: string;
    name: string;
    hhmm: string;
    by: string;
    status: 'given' | 'skipped';
  }[];
}

export interface AlertSettings {
  telegram: { botReady: boolean; chatTitle: string | null; lastError: string | null };
  push: { publicKey: string | null; myDevices: number };
  /** 007 FR-612: who would get an alert right now. */
  coverage: {
    phones: number;
    people: number;
    telegram: boolean;
    /** 007 FR-616 (IMP-161, IMP-244): the people with alerts on, by name; `phones` = receiving. */
    who: { name: string; phones: number; devices: AlertDevice[] }[];
  };
  /** 004 FR-340 (D-026): the family's BP alert limit; both null when none is set. */
  bpLimit: BpLimit;
  /** 006 FR-508 (D-030): the evening summary's local hour (18-23), or null when it is off. */
  summaryHour: number | null;
}

/** 007 FR-616: one phone with alerts on. */
export interface AlertDevice {
  /** When its push service last took an alert for it; null = none yet. */
  lastSentAt: string | null;
  /** It failed 5 alerts in a row. */
  notReceiving: boolean;
}

export interface BpLimit {
  systolic: number | null;
  diastolic: number | null;
}

/** 015 (D-041): the emergency info screen. */
export interface EmergencyBody {
  /** 0 when never saved. */
  version: number;
  info: EmergencyInfo;
  updatedAt: string | null;
  updatedBy: string | null;
  /** FR-1503: read live from the schedule. */
  medicines: {
    name: string;
    kind: 'medicine' | 'insulin';
    doseText: string | null;
    times: string[];
    /** 013: null for a medicine with set times. */
    asNeeded: AsNeededLimits | null;
  }[];
  /** FR-1505: the latest 20 saves, newest first. */
  history: { at: string; by: string; parts: string[] }[];
}
