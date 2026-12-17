/**
 * Timezone helpers. Storage is always UTC; "dates" (YYYY-MM-DD) always mean a calendar day in
 * the user's IANA time zone. These helpers are the single place that converts between the two.
 */
import { TZDate } from '@date-fns/tz';

export interface WallClock {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(timeZone: string) {
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    fmtCache.set(timeZone, f);
  }
  return f;
}

/** Wall-clock components of an instant as seen in `timeZone`. */
export function toWallClock(instant: Date, timeZone: string): WallClock {
  const parts = partsFormatter(timeZone).formatToParts(instant);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') % 24,
    minute: get('minute'),
    second: get('second'),
  };
}

/** The UTC instant for a wall-clock time in `timeZone` (DST gaps roll forward). */
export function fromWallClock(w: WallClock, timeZone: string): Date {
  return new Date(new TZDate(w.year, w.month - 1, w.day, w.hour, w.minute, w.second, timeZone).getTime());
}

const pad = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD of an instant in `timeZone`. */
export function localDate(instant: Date, timeZone: string): string {
  const w = toWallClock(instant, timeZone);
  return `${w.year}-${pad(w.month)}-${pad(w.day)}`;
}

/** HH:mm of an instant in `timeZone`. */
export function localTime(instant: Date, timeZone: string): string {
  const w = toWallClock(instant, timeZone);
  return `${pad(w.hour)}:${pad(w.minute)}`;
}

export function parseDate(date: string): { year: number; month: number; day: number } {
  const [y, m, d] = date.split('-').map(Number);
  if (!y || !m || !d) throw new Error(`Invalid date ${date}`);
  return { year: y, month: m, day: d };
}

/** Add days to a YYYY-MM-DD string (pure calendar arithmetic, no time zone). */
export function addDays(date: string, days: number): string {
  const { year, month, day } = parseDate(date);
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  return dt.toISOString().slice(0, 10);
}

/** Day of week 0 = Sunday … 6 = Saturday for a YYYY-MM-DD string. */
export function dayOfWeek(date: string): number {
  const { year, month, day } = parseDate(date);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** [start, end) UTC instants covering a local calendar day — 23 or 25 hours long on DST days. */
export function dayRangeUtc(date: string, timeZone: string): { start: Date; end: Date } {
  const d = parseDate(date);
  const n = parseDate(addDays(date, 1));
  return {
    start: fromWallClock({ ...d, hour: 0, minute: 0, second: 0 }, timeZone),
    end: fromWallClock({ ...n, hour: 0, minute: 0, second: 0 }, timeZone),
  };
}

/** [start, end) UTC instants covering an inclusive range of local dates. */
export function rangeUtc(from: string, to: string, timeZone: string): { start: Date; end: Date } {
  return { start: dayRangeUtc(from, timeZone).start, end: dayRangeUtc(to, timeZone).end };
}

/** UTC instant for "date at HH:mm" in `timeZone`. */
export function atLocalTime(date: string, hhmm: string, timeZone: string): Date {
  const [hour, minute] = hhmm.split(':').map(Number);
  return fromWallClock({ ...parseDate(date), hour: hour ?? 0, minute: minute ?? 0, second: 0 }, timeZone);
}

/** Monday-based ISO week start (YYYY-MM-DD) for a date. */
export function weekStart(date: string): string {
  const dow = dayOfWeek(date);
  return addDays(date, -((dow + 6) % 7));
}

export function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
