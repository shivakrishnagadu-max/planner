import { describe, expect, it } from 'vitest';
import { localDate, localTime } from '@lp/shared';
import { parseCommand } from '../src/assistant/rules';

const tz = 'Asia/Kolkata';
// Thursday 17 Dec 2026, 10:00 IST
const now = new Date('2026-12-17T04:30:00Z');
const p = (t: string) => parseCommand(t, { now, timeZone: tz });

describe('assistant rule parser', () => {
  it('creates reminders with explicit times', () => {
    const r = p('Remind me to take my tablet at 9 PM');
    expect(r.intent).toBe('create_reminder');
    if (r.intent !== 'create_reminder') return;
    expect(r.title).toBe('Take my tablet');
    expect(localTime(new Date(r.at), tz)).toBe('21:00');
    expect(localDate(new Date(r.at), tz)).toBe('2026-12-17');
  });

  it('asks when AM/PM or time is missing', () => {
    expect(p('Remind me to call mom at 9').intent).toBe('clarify');
    expect(p('Pay electricity bill tomorrow').intent).toBe('clarify');
  });

  it('accepts a clarified follow-up', () => {
    const r = p('Pay electricity bill tomorrow 10 am');
    expect(r.intent).toBe('create_reminder');
    if (r.intent === 'create_reminder') {
      expect(localDate(new Date(r.at), tz)).toBe('2026-12-18');
      expect(r.title).toBe('Pay electricity bill');
    }
  });

  it('handles recurring phrases', () => {
    const w = p('Drink water every two hours');
    expect(w.intent).toBe('create_reminder');
    if (w.intent === 'create_reminder') expect(w.rrule).toBe('FREQ=HOURLY;INTERVAL=2');
    const s = p('Remind me to call a family member every Sunday at 6 pm');
    if (s.intent === 'create_reminder') {
      expect(s.rrule).toBe('FREQ=WEEKLY;BYDAY=SU');
      expect(localDate(new Date(s.at), tz)).toBe('2026-12-20');
    } else throw new Error(s.intent);
  });

  it('creates yearly birthday reminders', () => {
    const b = p('Create a birthday reminder for August 20');
    expect(b.intent).toBe('create_reminder');
    if (b.intent === 'create_reminder') {
      expect(b.rrule).toBe('FREQ=YEARLY');
      expect(localDate(new Date(b.at), tz)).toBe('2027-08-20');
    }
  });

  it('logs water and asks about vague quantities', () => {
    expect(p('I drank 250 ml water')).toEqual({ intent: 'log_water', amountMl: 250 });
    expect(p('I drank 1.5 litres of water')).toEqual({ intent: 'log_water', amountMl: 1500 });
    expect(p('I drank two glasses of water').intent).toBe('clarify');
  });

  it('logs sleep across midnight', () => {
    const s = p('I slept at 11 PM and woke up at 7 AM');
    expect(s.intent).toBe('log_sleep');
    if (s.intent === 'log_sleep') {
      expect(localDate(new Date(s.bedtime), tz)).toBe('2026-12-16');
      expect(localDate(new Date(s.wakeTime), tz)).toBe('2026-12-17');
    }
  });

  it('understands diary, queries, plan and photo commands', () => {
    expect(p("Add to today's diary that I went shopping")).toMatchObject({ intent: 'add_diary_entry', date: '2026-12-17', content: 'I went shopping' });
    expect(p('Show me my pending tasks').intent).toBe('query_pending_tasks');
    expect(p('What did I do last Monday?')).toEqual({ intent: 'query_day', date: '2026-12-14' });
    expect(p('How much water did I drink today?')).toEqual({ intent: 'query_water', date: '2026-12-17' });
    expect(p('Plan my day tomorrow')).toEqual({ intent: 'plan_day', date: '2026-12-18' });
    expect(p("Save this picture to today's calendar")).toEqual({ intent: 'attach_photo', date: '2026-12-17' });
  });

  it('creates events and tasks', () => {
    const e = p('Schedule a meeting with Sam tomorrow at 3 pm for 30 minutes');
    expect(e.intent).toBe('create_event');
    if (e.intent === 'create_event') {
      expect(localTime(new Date(e.startAt), tz)).toBe('15:00');
      expect((Date.parse(e.endAt!) - Date.parse(e.startAt)) / 60000).toBe(30);
    }
    expect(p('Add task buy groceries')).toMatchObject({ intent: 'create_task', title: 'Buy groceries' });
  });

  it('returns unknown for gibberish', () => {
    expect(p('purple elephants dance').intent).toBe('unknown');
  });
});
