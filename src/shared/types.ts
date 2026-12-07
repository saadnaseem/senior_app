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
