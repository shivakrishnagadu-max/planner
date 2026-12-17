import { describe, expect, it } from 'vitest';
import {
  addDays,
  atLocalTime,
  computeStreak,
  dayRangeUtc,
  expandOccurrences,
  findConflicts,
  freeSlots,
  localDate,
  localTime,
  nextOccurrence,
  planDay,
  validatePlan,
  SleepInput,
  CalendarEventInput,
  RRuleString,
} from './index';

const NY = 'America/New_York';
const IN = 'Asia/Kolkata';

describe('time', () => {
  it('computes local day ranges including DST days', () => {
    const spring = dayRangeUtc('2026-03-08', NY); // DST starts: 23h day
    expect((spring.end.getTime() - spring.start.getTime()) / 3600_000).toBe(23);
    const fall = dayRangeUtc('2026-11-01', NY); // DST ends: 25h day
    expect((fall.end.getTime() - fall.start.getTime()) / 3600_000).toBe(25);
    const ist = dayRangeUtc('2026-12-17', IN);
    expect(ist.start.toISOString()).toBe('2026-12-16T18:30:00.000Z');
  });

  it('round-trips local date/time', () => {
    const t = atLocalTime('2026-12-17', '21:00', IN);
    expect(localDate(t, IN)).toBe('2026-12-17');
    expect(localTime(t, IN)).toBe('21:00');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('recurrence', () => {
  it('keeps wall-clock time across DST', () => {
    const start = atLocalTime('2026-03-06', '21:00', NY);
    const occ = expandOccurrences({
      start,
      end: new Date(start.getTime() + 30 * 60_000),
      rrule: 'FREQ=DAILY',
      timeZone: NY,
      rangeStart: dayRangeUtc('2026-03-06', NY).start,
      rangeEnd: dayRangeUtc('2026-03-10', NY).end,
    });
    expect(occ).toHaveLength(5);
    for (const o of occ) expect(localTime(o.start, NY)).toBe('21:00');
    // UTC offset changed between the 7th and the 9th
    expect(occ[0]!.start.getUTCHours()).toBe(2);
    expect(occ[4]!.start.getUTCHours()).toBe(1);
  });

  it('expands weekly rules only within range', () => {
    const start = atLocalTime('2026-12-06', '10:00', IN); // a Sunday
    const occ = expandOccurrences({
      start,
      end: start,
      rrule: 'FREQ=WEEKLY;BYDAY=SU',
      timeZone: IN,
      rangeStart: dayRangeUtc('2026-12-01', IN).start,
      rangeEnd: dayRangeUtc('2026-12-31', IN).end,
    });
    expect(occ.map((o) => localDate(o.start, IN))).toEqual(['2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27']);
  });

  it('includes multi-day non-recurring events that overlap the range', () => {
    const start = atLocalTime('2026-12-15', '09:00', IN);
    const end = atLocalTime('2026-12-18', '17:00', IN);
    const r = dayRangeUtc('2026-12-17', IN);
    expect(expandOccurrences({ start, end, timeZone: IN, rangeStart: r.start, rangeEnd: r.end })).toHaveLength(1);
  });

  it('finds next occurrence for reminders', () => {
    const start = atLocalTime('2026-12-01', '21:00', IN);
    const after = atLocalTime('2026-12-17', '21:00', IN);
    const next = nextOccurrence({ start, rrule: 'FREQ=DAILY', timeZone: IN, after });
    expect(localDate(next!, IN)).toBe('2026-12-18');
    expect(nextOccurrence({ start, timeZone: IN, after })).toBeNull();
    const every2h = nextOccurrence({ start, rrule: 'FREQ=HOURLY;INTERVAL=2', timeZone: IN, after });
    expect(localTime(every2h!, IN)).toBe('23:00');
  });
});

describe('habits', () => {
  it('keeps the streak alive when today is still pending', () => {
    const r = computeStreak({ frequency: 'daily' }, ['2026-12-14', '2026-12-15', '2026-12-16'], '2026-12-17');
    expect(r.current).toBe(3);
    expect(r.best).toBe(3);
  });
  it('breaks the streak after a missed day', () => {
    const r = computeStreak({ frequency: 'daily' }, ['2026-12-10', '2026-12-11', '2026-12-15', '2026-12-17'], '2026-12-17');
    expect(r.current).toBe(1);
    expect(r.best).toBe(2);
  });
  it('skips unscheduled days for custom habits', () => {
    // Mon/Wed/Fri habit: 2026-12-14 Mon, 16 Wed — Tue not scheduled, Thu 17 is today (not scheduled)
    const r = computeStreak({ frequency: 'custom', daysOfWeek: [1, 3, 5] }, ['2026-12-11', '2026-12-14', '2026-12-16'], '2026-12-17');
    expect(r.current).toBe(3);
  });
  it('counts weekly streaks by target', () => {
    const r = computeStreak(
      { frequency: 'weekly', targetPerWeek: 2 },
      ['2026-12-01', '2026-12-03', '2026-12-08', '2026-12-10', '2026-12-15'],
      '2026-12-17',
    );
    expect(r.unit).toBe('weeks');
    expect(r.current).toBe(2);
  });
});

describe('planner', () => {
  const day = '2026-12-17';
  const ws = atLocalTime(day, '08:00', IN);
  const we = atLocalTime(day, '18:00', IN);
  const meeting = { start: atLocalTime(day, '10:00', IN), end: atLocalTime(day, '11:00', IN), title: 'Meeting' };

  it('computes free slots around busy blocks', () => {
    const slots = freeSlots(ws, we, [meeting]);
    expect(slots).toHaveLength(2);
    expect(localTime(slots[0]!.end, IN)).toBe('10:00');
  });

  it('detects conflicts', () => {
    expect(findConflicts({ start: atLocalTime(day, '10:30', IN), end: atLocalTime(day, '12:00', IN) }, [meeting])).toHaveLength(1);
    expect(findConflicts({ start: atLocalTime(day, '11:00', IN), end: atLocalTime(day, '12:00', IN) }, [meeting])).toHaveLength(0);
  });

  it('schedules by priority without overlapping events', () => {
    const plan = planDay({
      windowStart: ws,
      windowEnd: we,
      now: atLocalTime(day, '07:00', IN),
      busy: [meeting],
      tasks: [
        { id: 'a', title: 'Low', priority: 'low', estimateMinutes: 60 },
        { id: 'b', title: 'Urgent', priority: 'urgent', estimateMinutes: 90 },
        { id: 'c', title: 'Huge', priority: 'high', estimateMinutes: 900 },
      ],
    });
    expect(plan.items[0]!.taskId).toBe('b');
    expect(localTime(plan.items[0]!.start, IN)).toBe('08:00');
    expect(plan.unscheduled.map((u) => u.taskId)).toEqual(['c']);
    expect(validatePlan(plan.items, [meeting], ws, we)).toEqual([]);
  });

  it('rejects overlapping proposals', () => {
    const bad = [{ taskId: 'x', start: atLocalTime(day, '10:15', IN), end: atLocalTime(day, '10:45', IN) }];
    expect(validatePlan(bad, [meeting], ws, we)).toContain('Item 1 overlaps an existing event');
  });
});

describe('schemas', () => {
  it('validates sleep ordering', () => {
    expect(SleepInput.safeParse({ bedtime: '2026-12-16T17:30:00Z', wakeTime: '2026-12-17T01:30:00Z' }).success).toBe(true);
    expect(SleepInput.safeParse({ bedtime: '2026-12-17T01:30:00Z', wakeTime: '2026-12-16T17:30:00Z' }).success).toBe(false);
  });
  it('validates events and rrules', () => {
    expect(
      CalendarEventInput.safeParse({ title: 'x', startAt: '2026-12-17T10:00:00Z', endAt: '2026-12-17T09:00:00Z' }).success,
    ).toBe(false);
    expect(RRuleString.safeParse('FREQ=WEEKLY;BYDAY=MO,WE').success).toBe(true);
    expect(RRuleString.safeParse('DROP TABLE users').success).toBe(false);
  });
});
