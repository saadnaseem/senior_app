/** "active now", "Active 5 min ago", "Active yesterday" (FR-013). */
export function lastActive(iso: string | null, now: Date = new Date()): string {
  if (!iso) return 'Not active yet';
  const diff = Math.max(0, now.getTime() - Date.parse(iso));
  const min = Math.floor(diff / 60_000);
  if (min < 2) return 'Active now';
  if (min < 60) return `Active ${min} min ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `Active ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Active yesterday';
  if (days < 30) return `Active ${days} days ago`;
  return `Active ${new Date(iso).toLocaleDateString('en', { day: 'numeric', month: 'short' })}`;
}

/** Clock time on this phone, e.g. "8:15 PM". */
export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' });
}

/** "just now", "5 min ago", "yesterday" (FR-108). */
export function ago(iso: string, now: Date = new Date()): string {
  const min = Math.floor(Math.max(0, now.getTime() - Date.parse(iso)) / 60_000);
  if (min < 2) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return new Date(iso).toLocaleDateString('en', { day: 'numeric', month: 'short' });
}
