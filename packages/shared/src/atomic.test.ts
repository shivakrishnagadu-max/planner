import { describe, expect, it } from 'vitest';
import { ANCHORS, completeCue, cueLabel, habitRhythm, periodOfRoutine, periodOfTime, tinySteps, toRoutine } from './atomic';
import { HabitInput, HabitPatch, TaskPatch } from './schemas';

const daily = { frequency: 'daily' as const };
const today = '2026-12-17'; // Thursday
const since = '2026-11-01';

describe('never miss twice', () => {
  it('tells one missed day from a couple', () => {
    expect(habitRhythm(daily, ['2026-12-16'], today, since)).toEqual({ state: 'ok', missed: null });
    expect(habitRhythm(daily, ['2026-12-15'], today, since)).toEqual({ state: 'missed_yesterday_only', missed: '2026-12-16' });
    expect(habitRhythm(daily, ['2026-12-14'], today, since).state).toBe('missed_two_plus');
    expect(habitRhythm(daily, [], today, since).state).toBe('missed_two_plus');
  });

  it('ignores whether today itself is done', () => {
    expect(habitRhythm(daily, ['2026-12-15', today], today, since).state).toBe('missed_yesterday_only');
  });

  it('is quiet for new habits, and for a first day that was missed', () => {
    expect(habitRhythm(daily, [], today, today).state).toBe('ok');
    expect(habitRhythm(daily, [], today, '2026-12-16').state).toBe('ok');
  });

  it('uses planned days only', () => {
    const mondays = { frequency: 'custom' as const, daysOfWeek: [1] };
    expect(habitRhythm(mondays, ['2026-12-07'], today, since)).toEqual({ state: 'missed_yesterday_only', missed: '2026-12-14' });
    // Seen from the next Monday, the last tick is exactly two weeks back.
    expect(habitRhythm(mondays, ['2026-12-07'], '2026-12-21', since).state).toBe('missed_yesterday_only');
    expect(habitRhythm(mondays, ['2026-11-30'], today, since).state).toBe('missed_two_plus');
    expect(habitRhythm({ frequency: 'weekly', targetPerWeek: 3 }, [], today, since).state).toBe('ok');
  });
});

describe('cues', () => {
  it('maps spoken moments to the chips, and keeps other words as they are', () => {
    expect(toRoutine('I wake up')).toBe('Wake up');
    expect(toRoutine('waking up')).toBe('Wake up');
    expect(toRoutine('my morning coffee')).toBe('Morning tea/coffee');
    expect(toRoutine('lunch')).toBe('Finish lunch');
    expect(toRoutine('evening tea')).toBe('evening tea');
    expect(toRoutine('lunch with the team')).toBe('lunch with the team');
  });

  it('picks the part of the day', () => {
    for (const a of ANCHORS) expect(periodOfRoutine(a.routine)).toBe(a.period);
    expect(periodOfRoutine('evening tea')).toBe('evening');
    expect(periodOfRoutine('breakfast')).toBe('morning');
    expect(['03:59', '04:00', '12:00', '17:00'].map(periodOfTime)).toEqual(['evening', 'morning', 'day', 'evening']);
  });

  it('keeps one kind of cue and lets the period be overridden', () => {
    expect(completeCue({ cueType: 'time', cueTime: '07:00', anchorRoutine: 'Wake up' })).toEqual({ cueType: 'time', anchorRoutine: null, cueTime: '07:00', dayPeriod: 'morning' });
    expect(completeCue({ anchorRoutine: 'Finish lunch', dayPeriod: 'evening' }).dayPeriod).toBe('evening');
    expect(completeCue({})).toEqual({ cueType: 'routine', anchorRoutine: null, cueTime: null, dayPeriod: null });
    expect(completeCue({ cueType: 'anytime', anchorRoutine: 'Wake up', cueTime: '07:00', dayPeriod: 'day' })).toEqual({ cueType: 'anytime', anchorRoutine: null, cueTime: null, dayPeriod: 'day' });
  });

  it('reads well', () => {
    expect(cueLabel({ cueType: 'routine', anchorRoutine: 'Finish lunch', cueTime: null })).toBe('After lunch');
    expect(cueLabel({ cueType: 'routine', anchorRoutine: 'evening tea', cueTime: null })).toBe('After evening tea');
    expect(cueLabel({ cueType: 'time', anchorRoutine: null, cueTime: '00:05' })).toBe('At 12:05 AM');
    expect(cueLabel({ cueType: 'routine', anchorRoutine: null, cueTime: null })).toBeNull();
    expect(cueLabel({ cueType: 'anytime', anchorRoutine: null, cueTime: null })).toBeNull();
  });
});

describe('schemas and tiny steps', () => {
  it('always offers two different short steps', () => {
    for (const t of ['Finish the quarterly report', 'Clean the garage', 'xyz', 'Book flights']) {
      const [a, b] = tinySteps(t);
      expect(a).not.toBe(b);
      expect(Math.max(a.length, b.length)).toBeLessThanOrEqual(120);
    }
    expect(tinySteps('Breadth of already')).toEqual(tinySteps('xyz')); // whole words only
  });

  it('defaults to a routine cue, never in a patch', () => {
    expect(HabitInput.parse({ name: 'Read' }).cueType).toBe('routine');
    expect(HabitInput.parse({ name: 'Read', cueType: 'anytime' }).cueType).toBe('anytime');
    expect(HabitPatch.parse({ name: 'Read' })).toEqual({ name: 'Read' });
    expect(HabitInput.safeParse({ name: 'Read', cueTime: '7am' }).success).toBe(false);
  });

  it('never lets a task edit set the shrink fields', () => {
    expect(TaskPatch.parse({ title: 'A', isShrunk: true, originalTitle: 'x', rolloverCount: 9 })).toEqual({ title: 'A' });
  });
});
