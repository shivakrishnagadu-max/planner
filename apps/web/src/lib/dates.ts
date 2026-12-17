/**
 * Display helpers. All formatting uses the user's configured IANA zone (from their profile),
 * not the browser's, so the app is consistent across devices and travel.
 */
import { addDays, atLocalTime, localDate, localTime } from '@lp/shared';
import { useMe } from '@/hooks/useMe';

export { addDays, atLocalTime, localDate, localTime };

export function useTimeZone(): string {
  const me = useMe();
  return me.data?.profile.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function useToday(): string {
  return localDate(new Date(), useTimeZone());
}

export function fmtTime(iso: string | Date, tz: string) {
  return new Intl.DateTimeFormat(undefined, { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
}

export function fmtDateTime(iso: string | Date, tz: string) {
  return new Intl.DateTimeFormat(undefined, { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
}

/** Format a YYYY-MM-DD calendar date (no time-zone shifting). */
export function fmtDate(date: string, opts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) {
  return new Intl.DateTimeFormat(undefined, { ...opts, timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
}

export function fmtDuration(minutes: number | null | undefined) {
  if (minutes == null) return '—';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h ? `${h}h ${m ? `${m}m` : ''}`.trim() : `${m}m`;
}

/** Value for <input type="datetime-local"> from an ISO instant, in the user's zone. */
export function toLocalInput(iso: string | Date, tz: string) {
  const d = new Date(iso);
  return `${localDate(d, tz)}T${localTime(d, tz)}`;
}

/** ISO instant from a datetime-local value interpreted in the user's zone. */
export function fromLocalInput(value: string, tz: string) {
  const [date, time] = value.split('T');
  return atLocalTime(date!, (time ?? '00:00').slice(0, 5), tz).toISOString();
}

export function greeting(hour: number) {
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function monthMatrix(year: number, month: number): string[] {
  // 6 weeks × 7 days starting Monday, as YYYY-MM-DD strings
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const dow = new Date(`${first}T00:00:00Z`).getUTCDay();
  const start = addDays(first, -((dow + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}
