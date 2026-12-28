import { describe, expect, it } from 'vitest';
import { localDate, localTime } from '@lp/shared';
import { parseCommand, parseCommands } from '../src/assistant/rules';
import { readAiIntents } from '../src/assistant/intents';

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

  it('cleans mid-sentence reminder clauses from titles', () => {
    const r = p('Book train tomorrow so remind me tomorrow that to take the train ticket at 10:00 oclock');
    expect(r.intent).toBe('create_reminder');
    if (r.intent !== 'create_reminder') return;
    expect(r.title).toBe('Book train ticket');
    expect(localDate(new Date(r.at), tz)).toBe('2026-12-18');
    expect(localTime(new Date(r.at), tz)).toBe('10:00');
  });

  it('logs food from ate/had phrasing', () => {
    expect(p('I ate 2 chapatis log it.')).toMatchObject({ intent: 'log_food', text: '2 chapatis' });
    expect(p('I had a cup of rice.')).toMatchObject({ intent: 'log_food', text: 'a cup of rice.' });
    expect(p('I ate 2 rotis and dal for lunch')).toMatchObject({ intent: 'log_food', meal: 'lunch' });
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

  it('understands "in/after N minutes" reminders and keeps the title clean', () => {
    const r = p('Remind me to play songs after 10 minutes');
    expect(r).toMatchObject({ intent: 'create_reminder', title: 'Play songs', rrule: null });
    if (r.intent !== 'create_reminder') throw new Error('expected reminder');
    expect(new Date(r.at).getTime() - now.getTime()).toBe(10 * 60_000);
    const h = p('remind me in half an hour to call Sam');
    expect(h).toMatchObject({ intent: 'create_reminder', title: 'Call Sam' });
    if (h.intent === 'create_reminder') expect(new Date(h.at).getTime() - now.getTime()).toBe(30 * 60_000);
    // A clarifying answer that repeats the phrase doesn't end up in the title twice.
    expect(p('Remind me to play songs after 10 minutes after 10 minutes')).toMatchObject({ title: 'Play songs' });
  });

  it('returns unknown for gibberish', () => {
    expect(p('purple elephants dance').intent).toBe('unknown');
  });
});

describe('multi-task messages', () => {
  const pm = (t: string) => parseCommands(t, { now, timeZone: tz });
  const titles = (t: string) => pm(t).intents.map((i) => ('title' in i ? i.title : i.intent));

  it('splits a dictated run-on list into separate tasks and keeps the plan request', () => {
    const r = pm('tomorrow I have to learn AI play with my kid and then sleep for some time and work on the planner plan it');
    expect(r.intents.map((i) => ('title' in i ? i.title : ''))).toEqual(['Learn AI', 'Play with my kid', 'Sleep for some time', 'Work on the planner']);
    expect(r.intents.every((i) => i.intent === 'create_task')).toBe(true);
    expect(r.planDate).toBe('2026-12-18');
    const t = r.intents[0]!;
    if (t.intent !== 'create_task') throw new Error('expected task');
    expect(localDate(new Date(t.dueAt!), tz)).toBe('2026-12-18');
  });

  it('splits on commas and verb-led "and", but not inside an item', () => {
    expect(titles('I need to buy milk and eggs, call mom and pay the electricity bill')).toEqual(['Buy milk and eggs', 'Call mom', 'Pay the electricity bill']);
    expect(titles('Today I have to go for a walk and read a book')).toEqual(['Go for a walk', 'Read a book']);
  });

  it('picks up per-item durations and times', () => {
    const r = pm('tomorrow I have to study for 2 hours, call Sam at 5 pm');
    const [a, b] = r.intents;
    if (a?.intent !== 'create_task' || b?.intent !== 'create_task') throw new Error('expected tasks');
    expect(a.title).toBe('Study');
    expect(a.estimateMinutes).toBe(120);
    expect(b.title).toBe('Call Sam');
    expect(localTime(new Date(b.dueAt!), tz)).toBe('17:00');
  });

  it('leaves single requests to the normal parser', () => {
    expect(pm('I need to buy milk').intents).toHaveLength(1);
    expect(pm('Plan my day tomorrow').intents[0]!.intent).toBe('plan_day');
    expect(pm('Remind me to call Mom at 6 PM and buy milk').intents).toHaveLength(1);
    expect(pm('What do I have to do today?').intents[0]!.intent).toBe('query_pending_tasks');
  });

  it('turns "plan it" with one task into a task plus a plan', () => {
    const r = pm('tomorrow I have to finish the report, plan it');
    expect(titles('tomorrow I have to finish the report, plan it')).toEqual(['Finish the report']);
    expect(r.planDate).toBe('2026-12-18');
  });
});

describe('different requests in one message', () => {
  const all = (t: string) => parseCommands(t, { now, timeZone: tz }).intents;
  const brief = (t: string) => all(t).map((i) => `${i.intent}:${'title' in i ? i.title : 'description' in i ? i.description : 'amountMl' in i ? i.amountMl : 'question' in i ? i.question : ''}`);

  it('understands every part, with or without punctuation', () => {
    const want = ['create_reminder:Call mom', 'log_expense:Groceries', 'create_task:Finish the report'];
    expect(brief('Remind me to call mom at 6 PM and I spent 250 on groceries and add a task to finish the report tomorrow')).toEqual(want);
    expect(brief('remind me to call mom at 6 pm I spent 250 on groceries add a task to finish the report tomorrow')).toEqual(want);
    expect(brief('Remind me to call mom. At 6 PM. I spent 250 on groceries. Add a task to finish the report tomorrow.')).toEqual(want);
    expect(all('I ate 2 chapatis for lunch then I drank 250 ml water and I slept at 11 PM and woke up at 7 AM').map((i) => i.intent)).toEqual(['log_food', 'log_water', 'log_sleep']);
  });

  it('keeps each time and day with its own part', () => {
    const at = (i: ReturnType<typeof all>[number]) => (i.intent === 'create_reminder' ? `${localDate(new Date(i.at), tz)} ${localTime(new Date(i.at), tz)}` : i.intent);
    expect(all('Remind me to take my tablet at 11 PM and remind me to pay the rent tomorrow at 10 AM').map(at)).toEqual(['2026-12-17 23:00', '2026-12-18 10:00']);
    expect(all('Tomorrow remind me to call mom at 5 PM and remind me to pay the rent at 6 PM').map(at)).toEqual(['2026-12-18 17:00', '2026-12-18 18:00']);
  });

  it('names the unclear part and keeps the clear ones', () => {
    expect(brief('Remind me to call Ravi and I spent 90 on tea')).toEqual(['clarify:“Remind me to call Ravi”: What time should I remind you?', 'log_expense:Tea']);
  });

  it('does not cut a single request in half', () => {
    expect(brief('Remind me to call Sam and Priya at 11 PM')).toEqual(['create_reminder:Call Sam and Priya']);
    expect(brief('Remind me to tell Sam that I paid the rent at 11 PM')).toEqual(['create_reminder:Tell Sam that I paid the rent']);
    expect(brief('Remind me to check how much I spent at 11 PM')).toEqual(['create_reminder:Check how much I spent']);
    expect(brief('I need to call the bank tomorrow so remind me at 9 AM')).toEqual(['create_reminder:Call the bank']);
    expect(all('Add to my diary that I met Sam and spent 200 on lunch and felt great')).toMatchObject([{ intent: 'add_diary_entry', content: 'I met Sam and spent 200 on lunch and felt great' }]);
    expect(brief('I need to buy milk and I need to call mom')).toEqual(['create_task:Buy milk', 'create_task:Call mom']);
  });
});

describe('reading the AI answer', () => {
  const water = { intent: 'log_water', amountMl: 250 };
  it('keeps the valid items when one is malformed, and says one is missing', () => {
    expect(readAiIntents({ intents: [water, { intent: 'create_reminder', title: 'Call mom', at: 'six' }] })).toMatchObject([water, { intent: 'clarify' }]);
    expect(readAiIntents(water)).toEqual([water]);
    expect(readAiIntents({ intents: [{ intent: 'unknown' }] })).toEqual([]);
    expect(readAiIntents(null)).toEqual([]);
  });
});

describe('spending', () => {
  const expense = (t: string) => {
    const i = p(t);
    if (i.intent !== 'log_expense') throw new Error(`expected log_expense, got ${JSON.stringify(i)}`);
    return i;
  };

  it('logs common spending phrases', () => {
    expect(expense('I spent 250 on groceries')).toMatchObject({ amount: 250, description: 'Groceries' });
    expect(expense('paid ₹1,200 for the electricity bill')).toMatchObject({ amount: 1200, description: 'Electricity bill' });
    expect(expense('bought milk for 60')).toMatchObject({ amount: 60, description: 'Milk' });
    expect(expense('lunch cost 349.50')).toMatchObject({ amount: 349.5, description: 'Lunch' });
    expect(expense('spent 1.5k on shoes')).toMatchObject({ amount: 1500, description: 'Shoes' });
  });

  it('picks up payment method, tags and past dates', () => {
    const e = expense('yesterday I paid 300 for a cab via UPI, tag it travel');
    expect(e).toMatchObject({ amount: 300, description: 'Cab', paymentMethod: 'upi', tags: ['travel'] });
    expect(localDate(new Date(e.spentAt!), tz)).toBe('2026-12-16');
    expect(expense('spent 120 on coffee #treats').tags).toEqual(['treats']);
  });

  it('does not log future or imperative payments as spending', () => {
    expect(p('pay rent at 9 AM tomorrow').intent).toBe('create_reminder');
    expect(p('I need to pay 500 for school fees').intent).toBe('create_task');
  });

  it('splits several expenses in one message', () => {
    const r = parseCommands('yesterday I spent 200 on lunch and 300 on the cab', { now, timeZone: tz });
    expect(r.intents.map((i) => (i.intent === 'log_expense' ? [i.description, i.amount] : i.intent))).toEqual([
      ['Lunch', 200],
      ['Cab', 300],
    ]);
    const tagged = parseCommands('yesterday I spent 200 on lunch and 300 on the cab, tag it food', { now, timeZone: tz });
    expect(tagged.intents.map((i) => (i.intent === 'log_expense' ? [i.description, i.tags, localDate(new Date(i.spentAt!), tz)] : i.intent))).toEqual([
      ['Lunch', ['food'], '2026-12-16'],
      ['Cab', ['food'], '2026-12-16'],
    ]);
  });

  it('answers spending questions', () => {
    expect(p('How much did I spend this month?')).toMatchObject({ intent: 'query_spending', period: 'month', tag: null });
    expect(p('how much did I spend on food last month')).toMatchObject({ intent: 'query_spending', period: 'last_month', tag: 'food' });
  });
});

describe('habit stacking and shrinking', () => {
  it('attaches a habit to a moment', () => {
    expect(p('I want to stretch after evening tea')).toEqual({ intent: 'create_habit', name: 'Stretch', after: 'evening tea', dayPeriod: 'evening' });
    expect(p('I’d like to read 5 pages after I wake up.')).toMatchObject({ intent: 'create_habit', name: 'Read 5 pages', after: 'Wake up', dayPeriod: 'morning' });
    expect(p('After lunch, I will walk for a bit')).toMatchObject({ intent: 'create_habit', name: 'Walk for a bit', after: 'Finish lunch', dayPeriod: 'day' });
    expect(parseCommands('I want to stretch and breathe after dinner', { now, timeZone: tz }).intents).toMatchObject([{ intent: 'create_habit', name: 'Stretch and breathe' }]);
  });

  it('leaves one-off things and reminders alone', () => {
    for (const t of ['Remind me to stretch after 2 hours', 'I want to call mum after lunch tomorrow', 'Meeting with Sam after lunch', 'I will call Ravi after lunch', 'I need to call the bank after 5 pm'])
      expect(p(t).intent).not.toBe('create_habit');
  });

  it('understands "make it smaller"', () => {
    expect(p('Shrink the quarterly report')).toEqual({ intent: 'shrink_task', task: 'quarterly report' });
    expect(p('Shrink my essay to 2 mins')).toEqual({ intent: 'shrink_task', task: 'essay' });
    expect(p('Make “Clean the garage” smaller')).toEqual({ intent: 'shrink_task', task: 'Clean the garage' });
    expect(p('The tax form feels too big today')).toEqual({ intent: 'shrink_task', task: 'tax form' });
  });
});
