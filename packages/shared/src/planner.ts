/**
 * Deterministic day planning: free-slot computation, conflict detection and a greedy scheduler.
 * The AI may re-order or annotate the result, but every proposal is re-validated here so that
 * nothing overlaps a calendar event and nothing lands outside the user's day.
 */
import { PRIORITY_WEIGHT, type Priority } from './schemas';

export interface Interval {
  start: Date;
  end: Date;
}
export interface BusyBlock extends Interval {
  title: string;
  sourceId?: string;
}
export interface PlannableTask {
  id: string;
  title: string;
  priority: Priority;
  estimateMinutes?: number | null;
  dueAt?: Date | null;
}
export interface PlannedItem {
  taskId: string;
  title: string;
  start: Date;
  end: Date;
}

export const overlaps = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end;

/** Busy blocks that overlap `candidate`. */
export function findConflicts<T extends Interval>(candidate: Interval, existing: T[]): T[] {
  return existing.filter((e) => overlaps(candidate, e));
}

/** Merge overlapping/adjacent intervals. */
export function mergeIntervals<T extends Interval>(items: T[]): Interval[] {
  const sorted = [...items].sort((a, b) => a.start.getTime() - b.start.getTime());
  const out: Interval[] = [];
  for (const it of sorted) {
    const last = out[out.length - 1];
    if (last && it.start <= last.end) {
      if (it.end > last.end) last.end = new Date(it.end);
    } else out.push({ start: new Date(it.start), end: new Date(it.end) });
  }
  return out;
}

/** Free gaps inside [windowStart, windowEnd) not covered by busy blocks, at least `minMinutes` long. */
export function freeSlots(windowStart: Date, windowEnd: Date, busy: Interval[], minMinutes = 15): Interval[] {
  const merged = mergeIntervals(busy.filter((b) => b.end > windowStart && b.start < windowEnd));
  const slots: Interval[] = [];
  let cursor = windowStart;
  for (const b of merged) {
    if (b.start > cursor) slots.push({ start: cursor, end: b.start < windowEnd ? b.start : windowEnd });
    if (b.end > cursor) cursor = b.end;
  }
  if (cursor < windowEnd) slots.push({ start: cursor, end: windowEnd });
  return slots.filter((s) => s.end.getTime() - s.start.getTime() >= minMinutes * 60_000);
}

const roundUpTo = (d: Date, minutes: number) => {
  const ms = minutes * 60_000;
  return new Date(Math.ceil(d.getTime() / ms) * ms);
};

export function taskOrder(a: PlannableTask, b: PlannableTask): number {
  const p = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
  if (p) return p;
  const ad = a.dueAt?.getTime() ?? Infinity;
  const bd = b.dueAt?.getTime() ?? Infinity;
  if (ad !== bd) return ad - bd;
  return (a.estimateMinutes ?? 30) - (b.estimateMinutes ?? 30);
}

export interface PlanResult {
  items: PlannedItem[];
  unscheduled: { taskId: string; title: string; reason: string }[];
  free: Interval[];
}

/**
 * Greedy scheduler: highest priority / earliest due first, each task placed into the earliest
 * free slot that fits, with a short buffer between items.
 */
export function planDay(opts: {
  windowStart: Date;
  windowEnd: Date;
  now: Date;
  busy: BusyBlock[];
  tasks: PlannableTask[];
  bufferMinutes?: number;
  defaultEstimate?: number;
  order?: string[]; // optional preferred order (e.g. from AI); unknown ids ignored
}): PlanResult {
  const buffer = (opts.bufferMinutes ?? 10) * 60_000;
  const start = roundUpTo(opts.now > opts.windowStart ? opts.now : opts.windowStart, 15);
  const busy: Interval[] = opts.busy.map((b) => ({ start: b.start, end: b.end }));
  let tasks = [...opts.tasks].sort(taskOrder);
  if (opts.order?.length) {
    const rank = new Map(opts.order.map((id, i) => [id, i]));
    tasks = tasks.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9) || taskOrder(a, b));
  }
  const items: PlannedItem[] = [];
  const unscheduled: PlanResult['unscheduled'] = [];
  for (const t of tasks) {
    const dur = (t.estimateMinutes ?? opts.defaultEstimate ?? 30) * 60_000;
    if (start >= opts.windowEnd) {
      unscheduled.push({ taskId: t.id, title: t.title, reason: 'No time left in the day' });
      continue;
    }
    const slot = freeSlots(start, opts.windowEnd, busy, 5).find((s) => s.end.getTime() - s.start.getTime() >= dur);
    if (!slot) {
      unscheduled.push({ taskId: t.id, title: t.title, reason: 'No free slot long enough' });
      continue;
    }
    const s = roundUpTo(slot.start, 5);
    const e = new Date(s.getTime() + dur);
    if (e > slot.end) {
      unscheduled.push({ taskId: t.id, title: t.title, reason: 'No free slot long enough' });
      continue;
    }
    items.push({ taskId: t.id, title: t.title, start: s, end: e });
    busy.push({ start: s, end: new Date(e.getTime() + buffer) });
  }
  items.sort((a, b) => a.start.getTime() - b.start.getTime());
  return { items, unscheduled, free: freeSlots(start, opts.windowEnd, busy) };
}

/** Validate a proposed schedule: inside window, no overlaps with busy blocks or with each other. */
export function validatePlan(
  items: { start: Date; end: Date; taskId: string }[],
  busy: Interval[],
  windowStart: Date,
  windowEnd: Date,
): string[] {
  const problems: string[] = [];
  items.forEach((it, i) => {
    if (it.end <= it.start) problems.push(`Item ${i + 1} ends before it starts`);
    if (it.start < windowStart || it.end > windowEnd) problems.push(`Item ${i + 1} is outside the planned day`);
    if (busy.some((b) => overlaps(it, b))) problems.push(`Item ${i + 1} overlaps an existing event`);
    if (items.some((o, j) => j !== i && overlaps(it, o))) problems.push(`Item ${i + 1} overlaps another planned task`);
  });
  return [...new Set(problems)];
}
