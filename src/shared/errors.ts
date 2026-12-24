// Error codes and the exact user-facing messages from requirements §7.
export const ERRORS = {
  invite_invalid: [404, 'This link no longer works — ask the family for a new one.'],
  pin_wrong: [401, "That PIN isn't right."],
  pin_locked: [429, 'Too many tries. Try again in 15 minutes.'],
  ticket_expired: [401, 'That took too long. Please enter the PIN again.'],
  name_taken: [409, 'Someone is already called that. Is that you?'],
  phone_not_known: [403, "This phone hasn't been used by that person before."], // 001 FR-057
  request_gone: [404, 'That request has ended. Please start again.'], // 001 FR-058
  name_invalid: [400, 'Please check the name.'],
  circle_full: [409, 'The circle already has 20 people. An admin can remove someone first.'],
  not_signed_in: [401, 'Ask a family member for the invite link.'],
  not_admin: [403, 'Only an admin can do that.'],
  not_allowed: [403, 'You can only change your own name.'],
  last_admin: [409, 'The circle needs at least one admin.'],
  member_not_found: [404, 'That person is no longer in the circle.'],
  setup_done: [409, 'The care circle is already set up.'],
  setup_code_wrong: [401, "That setup code isn't right."],
  schedule_conflict: [409, "Someone just changed this — here's the latest."],
  emergency_conflict: [409, 'Someone changed it just now. Your changes were not saved.'], // 015 FR-1506
  item_not_found: [404, 'That item has been stopped.'],
  schedule_full: [409, 'The schedule has 30 items, which is the most it can hold.'], // 002 FR-131: the route names the recipient
  dose_taken: [409, 'Someone already recorded this dose.'],
  as_needed_check: [409, 'It was given a short time ago. Check before giving it again.'], // 013 FR-1306
  conflict_retry: [409, 'Someone saved at the same moment. Please try again.'], // IMP-186
  dose_unknown: [404, 'That dose is not on the schedule.'],
  record_gone: [409, 'That was already undone.'],
  measurement_gone: [409, 'That entry was already removed.'],
  measurement_live: [409, 'That entry is still there.'], // 004 FR-312
  measurement_restored: [409, 'That entry was already put back or changed.'], // 004 FR-312
  too_old: [409, 'Days more than 30 days ago can no longer be changed.'],
  day_unknown: [404, 'That day is not in the care chart.'],
  unit_changed: [409, 'This item used another unit then. Check the number.'], // 012 FR-1114
  dose_closed: [409, 'That dose is already marked.'],
  dose_marked_today: [
    409,
    "Today's dose is already marked. Choose Start tomorrow, or undo it first.",
  ], // 002 FR-117
  not_ringing: [409, 'That dose is not due yet.'],
  telegram_not_ready: [409, 'The Telegram bot is not set up on the server yet.'],
  push_not_ready: [409, 'Phone alerts are not set up on the server yet.'],
  agents_off: [403, 'AI assistants are turned off for this family.'], // 014 FR-1401
  agent_gone: [404, 'That assistant is already disconnected.'], // 014 FR-1405
  rate_limited: [429, 'Too many calls in a minute. Wait a moment, then try again.'], // 014 FR-1434
  google_needed: [403, 'Sign in with Google to use admin tools.'], // 018 FR-1830
  google_already_linked: [409, 'That Google account is already linked.'], // 018 FR-1812: the route names it
  google_failed: [400, 'Google sign-in did not finish. Please try again.'], // 018 FR-1854
  google_instead: [403, 'Sign in with Google instead.'], // 018 FR-1840
  last_google_admin: [409, 'Link another admin first.'], // 018 FR-1814, FR-1833
  speech_off: [403, 'Speak is not turned on for this chart.'], // 017 FR-1701
  speech_failed: [502, 'That did not work. Nothing was saved. Try again, or type it.'], // FR-1715
  speech_too_big: [413, 'That recording is too long. Keep it under a minute.'], // FR-1713
  speech_type: [415, 'This phone’s recording could not be read. Type it instead.'], // FR-1713
  speech_limit: [429, 'Speak has been used a lot today. Use the usual buttons for now.'], // NFR-1704
  companion_off: [403, 'Companion is not turned on for this chart.'], // 019 FR-1901
  companion_day: [429, 'No more talk today.'], // NFR-1905
  companion_unavailable: [502, 'Cannot talk right now.'], // 019 §5
  invalid_input: [400, 'Something in the form needs fixing.'],
  unsupported: [415, 'Send JSON.'],
  wrong_origin: [403, 'This request came from another website.'], // 001 FR-066
  server_error: [500, 'Something went wrong on our side. Please try again.'],
} as const satisfies Record<string, readonly [number, string]>;

export type ErrorCode = keyof typeof ERRORS;

export interface ApiError {
  error: { code: ErrorCode; message: string; [extra: string]: unknown };
}
