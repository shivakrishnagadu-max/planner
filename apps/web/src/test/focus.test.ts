import { describe, expect, it } from 'vitest';
import { step, type FocusRun } from '@/features/focus/FocusProvider';
import { TECHNIQUES, plannedFocus, technique } from '@/features/focus/techniques';

const MIN = 60_000;
const T0 = Date.UTC(2027, 0, 4, 9, 0);

function runOf(id: FocusRun['technique'], minutes: number): FocusRun {
  return {
    id: 'r',
    taskId: null,
    taskTitle: null,
    technique: id,
    minutes,
    phases: technique(id).plan(minutes),
    index: 0,
    startedAt: new Date(T0).toISOString(),
    phaseStart: T0,
    pausedAt: null,
    pausedMs: 0,
    focusDoneMs: 0,
    fired: [],
    status: 'running',
    outcome: null,
    focusedMinutes: null,
    saved: 'no',
    ticking: false,
  };
}

describe('focus techniques', () => {
  it('plan the right rhythms', () => {
    expect(technique('pomodoro').plan(25).map((p) => `${p.kind[0]}${p.minutes}`)).toEqual(['f25', 'b5', 'f25', 'b5', 'f25', 'b5', 'f25', 'b15']);
    expect(technique('pomodoro').plan(50).map((p) => `${p.kind[0]}${p.minutes}`)).toEqual(['f50', 'b10', 'f50', 'b20']);
    expect(technique('sunset').plan(90).map((p) => `${p.kind[0]}${p.minutes}`)).toEqual(['f90', 'b20']);
    expect(plannedFocus(technique('pomodoro').plan(25))).toBe(100);
    for (const t of TECHNIQUES) expect(t.durations).toContain(t.defaultMinutes);
  });
});

describe('focus engine', () => {
  it('moves a Pomodoro from focus to break with a bell, and counts only focus time', () => {
    const r = runOf('pomodoro', 25);
    const { run, events } = step(r, T0 + 25 * MIN + 1000);
    expect(run.index).toBe(1);
    expect(run.phases[run.index]!.kind).toBe('break');
    expect(run.focusDoneMs).toBe(25 * MIN);
    // The 2-minutes-left cue and the end-of-round bell both came due.
    expect(events.map((e) => e.sound)).toEqual(['softBell', 'bell']);
    // The break starts exactly when the round ended, not when we noticed.
    expect(run.phaseStart).toBe(T0 + 25 * MIN);
  });

  it('catches up after the computer slept through several phases', () => {
    const { run } = step(runOf('pomodoro', 25), T0 + 61 * MIN); // 25 + 5 + 25 + 5 = 60, then 1 min into round 3
    expect(run.index).toBe(4);
    expect(run.phaseStart).toBe(T0 + 60 * MIN);
    expect(run.focusDoneMs).toBe(50 * MIN);
    expect(run.status).toBe('running');
  });

  it('pauses do not count', () => {
    const r = { ...runOf('candle', 30), pausedMs: 10 * MIN };
    expect(step(r, T0 + 35 * MIN).run.status).toBe('running'); // only 25 min of candle burned
    expect(step(r, T0 + 40 * MIN).run).toMatchObject({ status: 'done', outcome: 'completed', focusedMinutes: 30 });
  });

  it('fires each Sunset cue once: halfway gong, then the 10-minutes-left bell', () => {
    let r = runOf('sunset', 90);
    const a = step(r, T0 + 46 * MIN);
    expect(a.events.map((e) => e.sound)).toEqual(['softGong']);
    r = a.run;
    expect(step(r, T0 + 47 * MIN).events).toEqual([]);
    expect(step(r, T0 + 81 * MIN).events.map((e) => e.sound)).toEqual(['softBell']);
  });

  it('grows the plant in stages and blooms at the end', () => {
    const r = runOf('plant', 20);
    expect(step(r, T0 + 5 * MIN + 1).events.map((e) => e.sound)).toEqual(['sprout']);
    const done = step(r, T0 + 20 * MIN);
    expect(done.run).toMatchObject({ status: 'done', outcome: 'completed', focusedMinutes: 20 });
    expect(done.events.at(-1)!.sound).toBe('bloom');
  });

  it('leaves paused and finished runs alone', () => {
    const paused = { ...runOf('hourglass', 25), status: 'paused' as const, pausedAt: T0 + MIN };
    expect(step(paused, T0 + 60 * MIN).run).toBe(paused);
  });
});
