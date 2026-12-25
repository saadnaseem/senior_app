/**
 * 001 FR-070 (IMP-193): a name typed in Arabic, Urdu, Hebrew or another right-to-left script is
 * kept apart from what stands beside it. Without that, "عائشہ · 8:00 AM" is drawn with the time
 * on the wrong side of the name, and a list of names and times can read as another dose's time.
 */
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/;

/**
 * For text built as a string (a sheet's title, a log line, a button's name): the name inside
 * "first strong isolate" marks (U+2068 … U+2069). A name with no right-to-left letter comes back
 * as it is. In markup use `<bdi>` instead.
 */
export function isolate(name: string): string {
  return RTL.test(name) ? `\u2068${name}\u2069` : name;
}
