import type { FieldChange, ItemKind } from './schedule';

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
  circle: { recipientName: string; timeZone: string };
}

export interface PinOk {
  recipientName: string;
  members: MemberSummary[];
  joinTicket: string;
}

export interface ScheduleItem {
  id: string;
  version: number;
  kind: ItemKind;
  name: string;
  doseText: string | null;
  usualBy: string | null;
  times: string[];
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
