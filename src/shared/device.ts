/**
 * 001 FR-069 (IMP-268): what kind of phone a browser says it is, in words an admin knows, or null
 * when it cannot be told. An iPad asks for the desktop site, so most say "Computer".
 */
export function deviceLabel(userAgent: string | null | undefined): string | null {
  const ua = userAgent ?? '';
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android phone' : 'Android tablet';
  if (/Windows NT|Macintosh|CrOS|X11|Linux/.test(ua)) return 'Computer';
  return null;
}
