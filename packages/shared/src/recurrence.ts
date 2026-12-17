/**
 * Recurrence expansion that is correct across daylight-saving changes.
 *
 * Rules are expanded in "floating" wall-clock time: we encode the local wall-clock time of
 * DTSTART as if it were UTC, let rrule step through it (where every day is exactly 24h), then
 * convert each occurrence's wall-clock time back to a real instant in the user's time zone.
 * Result: "every day at 21:00" is 21:00 local before and after a DST switch.
 */
import { RRule } from 'rrule';
import { fromWallClock, toWallClock, type WallClock } from './time';

const toFloating = (w: WallClock) => new Date(Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second));
const fromFloating = (d: Date): WallClock => ({
  year: d.getUTCFullYear(),
  month: d.getUTCMonth() + 1,
  day: d.getUTCDate(),
  hour: d.getUTCHours(),
  minute: d.getUTCMinutes(),
  second: d.getUTCSeconds(),
});

function buildRule(rrule: string, start: Date, timeZone: string): RRule {
  const options = RRule.parseString(rrule);
  return new RRule({ ...options, dtstart: toFloating(toWallClock(start, timeZone)), tzid: null });
}

export interface Occurrence {
  start: Date;
  end: Date;
}

/**
 * All occurrences overlapping [rangeStart, rangeEnd). Non-recurring items return themselves when
 * they overlap. Capped to protect against pathological rules (e.g. MINUTELY over a year).
 */
export function expandOccurrences(opts: {
  start: Date;
  end: Date;
  rrule?: string | null;
  timeZone: string;
  rangeStart: Date;
  rangeEnd: Date;
  limit?: number;
}): Occurrence[] {
  const { start, end, rrule, timeZone, rangeStart, rangeEnd } = opts;
  const duration = Math.max(0, end.getTime() - start.getTime());
  const overlapsRange = (s: Date, e: Date) =>
    duration === 0 ? s >= rangeStart && s < rangeEnd : s < rangeEnd && e > rangeStart;
  if (!rrule) return overlapsRange(start, end) ? [{ start, end }] : [];
  const rule = buildRule(rrule, start, timeZone);
  // Widen the floating window by 2 days to absorb any offset difference, then filter exactly.
  const day = 86_400_000;
  const fStart = new Date(toFloating(toWallClock(rangeStart, timeZone)).getTime() - duration - 2 * day);
  const fEnd = new Date(toFloating(toWallClock(rangeEnd, timeZone)).getTime() + 2 * day);
  const limit = opts.limit ?? 1000;
  const out: Occurrence[] = [];
  rule.between(fStart, fEnd, true, (d) => {
    const s = fromWallClock(fromFloating(d), timeZone);
    const e = new Date(s.getTime() + duration);
    if (overlapsRange(s, e)) out.push({ start: s, end: e });
    return out.length < limit;
  });
  return out;
}

/** Next occurrence strictly after `after`, or null when the rule (or one-time item) is exhausted. */
export function nextOccurrence(opts: {
  start: Date;
  rrule?: string | null;
  timeZone: string;
  after: Date;
}): Date | null {
  const { start, rrule, timeZone, after } = opts;
  if (!rrule) return start > after ? start : null;
  if (start > after) return start;
  const rule = buildRule(rrule, start, timeZone);
  // Step in floating time, then confirm against real time (handles DST gaps/overlaps).
  let cursor = toFloating(toWallClock(after, timeZone));
  for (let i = 0; i < 5; i++) {
    const next = rule.after(cursor, false);
    if (!next) return null;
    const real = fromWallClock(fromFloating(next), timeZone);
    if (real > after) return real;
    cursor = next;
  }
  return null;
}

/** Human-friendly description, e.g. "every week on Sunday". */
export function describeRule(rrule: string | null | undefined): string {
  if (!rrule) return 'One time';
  try {
    return RRule.fromString(rrule).toText();
  } catch {
    return 'Custom repeat';
  }
}

export const RRULE_PRESETS = {
  daily: 'FREQ=DAILY',
  weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
  weekly: 'FREQ=WEEKLY',
  monthly: 'FREQ=MONTHLY',
  yearly: 'FREQ=YEARLY',
  every2hours: 'FREQ=HOURLY;INTERVAL=2',
} as const;
