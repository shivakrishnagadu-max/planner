/**
 * Small ideas borrowed from Atomic Habits. Pure functions shared by the web app and the API:
 *   tiny steps   — a 2-minute version of a task or habit (used when AI is off or slow);
 *   cues         — the daily moment a habit is attached to, and the part of the day it shows in;
 *   habitRhythm  — "never miss twice": did they miss once, or a couple of planned days?
 */
import { isScheduledOn, type HabitRule } from './habits';
import { addDays } from './time';

export type DayPeriod = 'morning' | 'day' | 'evening';
export const DAY_PERIOD_LABEL: Record<DayPeriod, string> = { morning: 'Morning', day: 'Day', evening: 'Evening' };

// ---------- cues ----------
export interface Anchor {
  /** Stored in habits.anchor_routine and shown on the chip. */
  routine: string;
  /** Fits "After I …". */
  verb: string;
  /** Shown under the habit. */
  label: string;
  period: DayPeriod;
}

export const ANCHORS: readonly Anchor[] = [
  { routine: 'Wake up', verb: 'wake up', label: 'After waking up', period: 'morning' },
  { routine: 'Brush teeth', verb: 'brush my teeth', label: 'After brushing teeth', period: 'morning' },
  { routine: 'Morning tea/coffee', verb: 'have my morning tea/coffee', label: 'After morning tea/coffee', period: 'morning' },
  { routine: 'Finish lunch', verb: 'finish lunch', label: 'After lunch', period: 'day' },
  { routine: 'Close work laptop', verb: 'close my work laptop', label: 'After closing my laptop', period: 'evening' },
  { routine: 'Close the Day', verb: 'close the day', label: 'After closing the day', period: 'evening' },
];

export const findAnchor = (routine: string | null | undefined): Anchor | undefined => ANCHORS.find((a) => a.routine.toLowerCase() === routine?.trim().toLowerCase());

const SPOKEN: [RegExp, string][] = [
  [/^(?:i |my )?(?:wak(?:e|ing) up|get(?:ting)? up)(?: in the morning)?$/i, 'Wake up'],
  [/^(?:i )?(?:brush(?:ing)?)(?: my)?(?: teeth)?$/i, 'Brush teeth'],
  [/^(?:i )?(?:(?:have|drink|having|drinking) )?(?:my )?morning (?:tea|coffee|chai|tea\/coffee)$/i, 'Morning tea/coffee'],
  [/^(?:i )?(?:(?:finish|have|eat|finishing) )?(?:my )?lunch$/i, 'Finish lunch'],
  [/^(?:i )?(?:clos(?:e|ing)|shut(?:ting)?) (?:my |the )?(?:work )?laptop$/i, 'Close work laptop'],
  [/^(?:i )?clos(?:e|ing) the day$/i, 'Close the Day'],
];

/** "I wake up" → "Wake up"; "my evening tea" → "evening tea" (kept in the user's own words). */
export function toRoutine(spoken: string): string {
  const s = spoken.trim().replace(/[.!?]+$/, '');
  return SPOKEN.find(([r]) => r.test(s))?.[1] ?? findAnchor(s)?.routine ?? s.replace(/^(?:my|the)\s+/i, '');
}

export const periodOfTime = (hhmm: string): DayPeriod => {
  const h = Number(hhmm.slice(0, 2));
  return h >= 4 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'day' : 'evening';
};

/** Best guess for a routine in the user's own words; they can always change it. */
export function periodOfRoutine(routine: string): DayPeriod {
  const known = findAnchor(routine);
  if (known) return known.period;
  if (/\b(evening|dinner|supper|night|bed|bedtime|laptop|work|office|sunset)\b/i.test(routine)) return 'evening';
  if (/\b(morning|wak\w*|get up|getting up|brush\w*|breakfast|sunrise|shower)\b/i.test(routine)) return 'morning';
  return 'day';
}

export interface Cue {
  cueType: 'routine' | 'time' | 'anytime';
  anchorRoutine: string | null;
  cueTime: string | null;
  dayPeriod: DayPeriod | null;
}

/** Fill in what follows from the rest: only one kind of cue at a time, and its part of the day. */
export function completeCue(c: Partial<Cue>): Cue {
  const cueType = c.cueType ?? 'routine';
  const anchorRoutine = cueType === 'routine' ? (c.anchorRoutine ?? null) : null;
  const cueTime = cueType === 'time' ? (c.cueTime ?? null) : null;
  return { cueType, anchorRoutine, cueTime, dayPeriod: c.dayPeriod ?? (anchorRoutine ? periodOfRoutine(anchorRoutine) : cueTime ? periodOfTime(cueTime) : null) };
}

const clock = (hhmm: string) => {
  const h = Number(hhmm.slice(0, 2));
  return `${h % 12 || 12}:${hhmm.slice(3)} ${h < 12 ? 'AM' : 'PM'}`;
};

/** "After lunch", "After evening tea", "At 7:00 AM", or null for anytime / no moment picked. */
export function cueLabel(c: Pick<Cue, 'cueType' | 'anchorRoutine' | 'cueTime'>): string | null {
  if (c.cueType === 'anytime') return null;
  if (c.cueType === 'time') return c.cueTime ? `At ${clock(c.cueTime)}` : null;
  return c.anchorRoutine ? (findAnchor(c.anchorRoutine)?.label ?? `After ${c.anchorRoutine}`) : null;
}

// ---------- never miss twice ----------
export type HabitRhythm = 'ok' | 'missed_yesterday_only' | 'missed_two_plus';

/** Days of history (before the day shown) that habitRhythm looks at: two turns of a once-a-week day. */
export const RHYTHM_DAYS = 14;

/**
 * How the planned days before `date` went. "Yesterday" is the last planned day, so a Monday habit is
 * judged on last Monday. Weekly habits ("3× a week") have no fixed days and are always ok.
 * `since` = the local date the habit was created; earlier days count only if they were ticked.
 */
export function habitRhythm(rule: HabitRule, doneDates: Iterable<string>, date: string, since: string): { state: HabitRhythm; missed: string | null } {
  const ok = { state: 'ok' as const, missed: null };
  if (rule.frequency === 'weekly') return ok;
  const done = new Set(doneDates);
  const start = [...done, since].reduce((a, b) => (a < b ? a : b));
  let missed: string | null = null;
  for (let i = 1, d = addDays(date, -1); i <= RHYTHM_DAYS && d >= start; i++, d = addDays(d, -1)) {
    if (done.has(d)) return missed ? { state: 'missed_yesterday_only', missed } : ok;
    if (!isScheduledOn(rule, d)) continue;
    if (missed) return { state: 'missed_two_plus', missed };
    missed = d;
  }
  return ok;
}

// ---------- 2-minute steps ----------
const TINY: [RegExp, [string, string]][] = [
  [/\b(report|essay|blog|article|proposal|write|writing|draft|thesis|assignment)\b/i, ['Open it and write one rough sentence', 'Jot down three bullet points']],
  [/\b(e-?mails?|inbox|reply|message)\b/i, ['Open it and write just the first line', 'Reply to the easiest one']],
  [/\b(slides?|presentation|deck)\b/i, ['Open it and write one slide title', 'List three points to make']],
  [/\b(clean|tidy|declutter|organi[sz]e|kitchen|room|dishes|desk|garage|cupboard|wardrobe)\b/i, ['Put away five things', 'Clear one small surface']],
  [/\b(laundry|clothes|iron|ironing)\b/i, ['Put the clothes in one pile', 'Fold two things']],
  [/\b(walk|run|jog|steps)\b/i, ['Put on your shoes and step outside', 'Walk to the end of the street']],
  [/\b(gym|exercise|workout|yoga|stretch|push-?ups?|squats?)\b/i, ['Do one slow stretch', 'Put on your workout clothes']],
  [/\b(meditat\w*|breath\w*|pray\w*)\b/i, ['Sit down and take five slow breaths', 'Close your eyes for one minute']],
  [/\b(read|reading|book|pages?)\b/i, ['Read one page', 'Open the book to the right page']],
  [/\b(study|learn|course|revise|exam|homework|practi[sc]e)\b/i, ['Open your notes and read one paragraph', 'Write down one question']],
  [/\b(call|phone|ring)\b/i, ['Find the number and write one question', 'Dial, and just say hello']],
  [/\b(pay|bills?|tax|taxes|bank|insurance)\b/i, ['Open the bill and find the amount', 'Put the papers in one place']],
  [/\b(book|booking|tickets?|trip|travel|flight|hotel)\b/i, ['Open the site and pick the dates', 'Write down two options']],
  [/\b(cook|cooking|meal|recipe|bake)\b/i, ['Take out the ingredients', 'Wash or chop one thing']],
  [/\b(buy|shop|shopping|groceries)\b/i, ['Write the first three things on the list', 'Put your bag by the door']],
  [/\b(journal|diary)\b/i, ['Write one line about today', 'Write the date and one word']],
];

/** Two concrete 2-minute first steps for a title, with no AI. */
export const tinySteps = (title: string): [string, string] => TINY.find(([r]) => r.test(title))?.[1] ?? ['Get out what you need for it', 'Do only the very first step'];
