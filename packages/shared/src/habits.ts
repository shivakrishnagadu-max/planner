/** Habit scheduling and streak maths. Pure functions over YYYY-MM-DD strings. */
import { addDays, dayOfWeek, weekStart } from './time';

export interface HabitRule {
  frequency: 'daily' | 'weekly' | 'custom';
  targetPerWeek?: number | null;
  daysOfWeek?: number[] | null;
}

/** Is the habit expected on this date? (Weekly habits can be done on any day.) */
export function isScheduledOn(rule: HabitRule, date: string): boolean {
  if (rule.frequency === 'custom') return (rule.daysOfWeek ?? []).includes(dayOfWeek(date));
  return true;
}

export interface StreakResult {
  current: number;
  best: number;
  /** "days" for daily/custom, "weeks" for weekly. */
  unit: 'days' | 'weeks';
}

/**
 * Current and best streaks. The current streak is still "alive" if today is not done yet but the
 * previous scheduled period was completed — users shouldn't lose a streak at 8 AM.
 */
export function computeStreak(rule: HabitRule, doneDates: Iterable<string>, today: string): StreakResult {
  const done = new Set(doneDates);
  if (rule.frequency === 'weekly') return weeklyStreak(rule.targetPerWeek ?? 1, done, today);

  const sorted = [...done].filter((d) => d <= today).sort();
  if (sorted.length === 0) return { current: 0, best: 0, unit: 'days' };

  // Best: walk forward over scheduled days from the first completion.
  let best = 0;
  let run = 0;
  for (let d = sorted[0]!; d <= today; d = addDays(d, 1)) {
    if (!isScheduledOn(rule, d)) continue;
    if (done.has(d)) best = Math.max(best, ++run);
    else if (d !== today) run = 0;
  }

  // Current: walk backward over scheduled days; today may be pending.
  let current = 0;
  let d = today;
  if (isScheduledOn(rule, d) && !done.has(d)) d = addDays(d, -1);
  for (let guard = 0; guard < 3660; guard++, d = addDays(d, -1)) {
    if (!isScheduledOn(rule, d)) continue;
    if (!done.has(d)) break;
    current++;
  }
  return { current, best: Math.max(best, current), unit: 'days' };
}

function weeklyStreak(target: number, done: Set<string>, today: string): StreakResult {
  const perWeek = new Map<string, number>();
  for (const d of done) if (d <= today) perWeek.set(weekStart(d), (perWeek.get(weekStart(d)) ?? 0) + 1);
  const thisWeek = weekStart(today);
  const met = (w: string) => (perWeek.get(w) ?? 0) >= target;

  let current = 0;
  let w = met(thisWeek) ? thisWeek : addDays(thisWeek, -7);
  for (let guard = 0; guard < 520 && met(w); guard++, w = addDays(w, -7)) current++;

  const weeks = [...perWeek.keys()].sort();
  let best = 0;
  let run = 0;
  if (weeks.length) {
    for (let x = weeks[0]!; x <= thisWeek; x = addDays(x, 7)) {
      if (met(x)) best = Math.max(best, ++run);
      else if (x !== thisWeek) run = 0;
    }
  }
  return { current, best: Math.max(best, current), unit: 'weeks' };
}

/** Completion rate (0–1) over scheduled days in [from, to]. */
export function completionRate(rule: HabitRule, doneDates: Iterable<string>, from: string, to: string): number {
  const done = new Set(doneDates);
  if (rule.frequency === 'weekly') {
    let weeks = 0;
    let hits = 0;
    for (let w = weekStart(from); w <= to; w = addDays(w, 7)) {
      weeks++;
      let n = 0;
      for (let i = 0; i < 7; i++) if (done.has(addDays(w, i))) n++;
      hits += Math.min(1, n / (rule.targetPerWeek ?? 1));
    }
    return weeks ? hits / weeks : 0;
  }
  let scheduled = 0;
  let hits = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!isScheduledOn(rule, d)) continue;
    scheduled++;
    if (done.has(d)) hits++;
  }
  return scheduled ? hits / scheduled : 0;
}
