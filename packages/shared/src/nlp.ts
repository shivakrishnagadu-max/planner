/**
 * Small, deterministic English date/time phrase parser shared by the assistant's rule parser
 * (API) and the event form's title suggestions (web). No AI, no network.
 */
import { addDays, dayOfWeek, localDate } from './time';
export const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
export const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
export const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, half: 0.5 };

export interface ParseContext {
  now: Date;
  timeZone: string;
}

export interface TimeMatch {
  hhmm: string;
  ambiguous: boolean;
  text: string;
}

/** Find a clock time. "9 pm", "9:30am", "21:00", "noon", "midnight". "at 9" is ambiguous. */
export function findTime(s: string): TimeMatch | null {
  let m = s.match(/\b(noon|midday)\b/);
  if (m) return { hhmm: '12:00', ambiguous: false, text: m[0] };
  m = s.match(/\bmidnight\b/);
  if (m) return { hhmm: '00:00', ambiguous: false, text: m[0] };
  m = s.match(/\b(\d{1,2})(?::|\.)?(\d{2})?\s*(a\.?m\.?|p\.?m\.?)(?=\W|$)/);
  if (m) {
    let h = Number(m[1]);
    const min = Number(m[2] ?? 0);
    if (h < 1 || h > 12 || min > 59) return null;
    const pm = m[3]!.startsWith('p');
    if (pm && h !== 12) h += 12;
    if (!pm && h === 12) h = 0;
    return { hhmm: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`, ambiguous: false, text: m[0] };
  }
  m = s.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (m) {
    const h = Number(m[1]);
    // "09:30" or "21:30" are explicit 24h; "9:30" with h<=12 is ambiguous.
    const explicit = m[1]!.length === 2 || h > 12 || h === 0;
    return { hhmm: `${String(h).padStart(2, '0')}:${m[2]}`, ambiguous: !explicit, text: m[0] };
  }
  m = s.match(/\bat\s+(\d{1,2})\b(?!\s*(?:ml|l\b|liters?|litres?|minutes?|mins?|hours?|hrs?|th|st|nd|rd))/);
  if (m) {
    const h = Number(m[1]);
    if (h >= 13 && h <= 23) return { hhmm: `${h}:00`, ambiguous: false, text: m[0] };
    if (h >= 1 && h <= 12) return { hhmm: `${String(h).padStart(2, '0')}:00`, ambiguous: true, text: m[0] };
  }
  if (/\bmorning\b/.test(s)) return { hhmm: '09:00', ambiguous: false, text: 'morning' };
  if (/\bafternoon\b/.test(s)) return { hhmm: '15:00', ambiguous: false, text: 'afternoon' };
  if (/\bevening\b/.test(s)) return { hhmm: '19:00', ambiguous: false, text: 'evening' };
  if (/\btonight\b/.test(s)) return { hhmm: '20:00', ambiguous: false, text: 'tonight' };
  return null;
}

/** Find a calendar date relative to today in the user's zone. */
export function findDate(s: string, ctx: ParseContext, direction: 'future' | 'past' = 'future'): { date: string; text: string } | null {
  const today = localDate(ctx.now, ctx.timeZone);
  let m = s.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (m) return { date: m[1]!, text: m[0] };
  if ((m = s.match(/\bday after tomorrow\b/))) return { date: addDays(today, 2), text: m[0] };
  if ((m = s.match(/\b(today|tonight|this (?:morning|afternoon|evening))\b/))) return { date: today, text: m[0] };
  if ((m = s.match(/\btomorrow\b/))) return { date: addDays(today, 1), text: m[0] };
  if ((m = s.match(/\byesterday|last night\b/))) return { date: addDays(today, -1), text: m[0] };
  m = s.match(/\b(next|last|this|on|coming)?\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (m) {
    const target = DAYS.indexOf(m[2]!);
    const cur = dayOfWeek(today);
    const mod = m[1];
    if (mod === 'last' || (direction === 'past' && mod !== 'next' && mod !== 'coming')) {
      let diff = (cur - target + 7) % 7;
      if (diff === 0) diff = 7;
      return { date: addDays(today, -diff), text: m[0] };
    }
    let diff = (target - cur + 7) % 7;
    if (mod === 'next' && diff === 0) diff = 7;
    return { date: addDays(today, diff), text: m[0] };
  }
  const monthRe = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  m = s.match(new RegExp(`\\b${monthRe}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`)) ?? null;
  let month: number | undefined;
  let day: number | undefined;
  if (m) {
    month = MONTHS.indexOf(m[1]!.slice(0, 3)) + 1;
    day = Number(m[2]);
  } else {
    m = s.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${monthRe}\\b`));
    if (m) {
      day = Number(m[1]);
      month = MONTHS.indexOf(m[2]!.slice(0, 3)) + 1;
    }
  }
  if (m && month && day && day <= 31) {
    let year = Number(today.slice(0, 4));
    let date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (direction === 'future' && date < today) date = `${++year}-${date.slice(5)}`;
    if (direction === 'past' && date > today) date = `${--year}-${date.slice(5)}`;
    if (Number.isNaN(Date.parse(date))) return null;
    return { date, text: m[0] };
  }
  return null;
}

export function findRecurrence(s: string, startDate?: string): { rrule: string; text: string } | null {
  let m = s.match(/\bevery\s+(\d+|one|two|three|four|five|six|eight|twelve)\s+(hours?|minutes?|mins?)\b/);
  if (m) {
    const n = Number(m[1]) || NUMBER_WORDS[m[1]!] || 1;
    if (/^h/.test(m[2]!)) return { rrule: `FREQ=HOURLY;INTERVAL=${n}`, text: m[0] };
    return { rrule: `FREQ=MINUTELY;INTERVAL=${Math.max(15, n)}`, text: m[0] };
  }
  if ((m = s.match(/\bevery hour|hourly\b/))) return { rrule: 'FREQ=HOURLY', text: m[0] };
  if ((m = s.match(/\b(every\s*day|daily|each day|every night|every morning|every evening)\b/))) return { rrule: 'FREQ=DAILY', text: m[0] };
  if ((m = s.match(/\b(every\s+weekday|on weekdays)\b/))) return { rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', text: m[0] };
  if ((m = s.match(/\bevery\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)s?\b/)))
    return { rrule: `FREQ=WEEKLY;BYDAY=${BYDAY[DAYS.indexOf(m[1]!)]}`, text: m[0] };
  if ((m = s.match(/\b(every\s+week|weekly)\b/))) return { rrule: 'FREQ=WEEKLY', text: m[0] };
  if ((m = s.match(/\b(every\s+month|monthly)\b/))) return { rrule: 'FREQ=MONTHLY', text: m[0] };
  if ((m = s.match(/\b(every\s+year|yearly|annually)\b/))) return { rrule: 'FREQ=YEARLY', text: m[0] };
  if (/\b(birthday|anniversary)\b/.test(s) && startDate) return { rrule: 'FREQ=YEARLY', text: '' };
  return null;
}

