/** 018 FR-1854: how a trip to Google ended, as the app is told in its address (`/google?r=…`). */
export const GOOGLE_RESULTS = [
  'in', // FR-1821: signed in on this phone
  'link', // FR-1810: ask whether to link
  'confirmed', // FR-1830: admin tools are open for 30 minutes
  'not_linked', // FR-1822
  'other', // signed in here as someone else
  'cancelled',
  'state', // did not start on this phone, or took longer than 10 minutes
  'email', // FR-1852: the account's email is not verified
  'failed',
  'locked', // FR-1854: too many starts
] as const;
export type GoogleResult = (typeof GOOGLE_RESULTS)[number];
