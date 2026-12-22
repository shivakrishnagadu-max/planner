import { describe, expect, it } from 'vitest';
import { suggestEvent } from './eventSuggest';

// Thursday 17 Dec 2026, 10:00 IST
const ctx = { now: new Date('2026-12-17T04:30:00Z'), timeZone: 'Asia/Kolkata' };
const s = (t: string) => suggestEvent(t, ctx);

describe('event suggestions from the title', () => {
  it('birthdays and anniversaries: all day, every year, family', () => {
    expect(s("Mom's birthday")).toMatchObject({ kind: 'birthday', category: 'family', allDay: true, rrule: 'FREQ=YEARLY' });
    expect(s('Our anniversary on 3 Feb')).toMatchObject({ kind: 'anniversary', allDay: true, rrule: 'FREQ=YEARLY', date: '2027-02-03', cleanTitle: 'Our anniversary' });
  });

  it('appointments pick health or personal, a date, a time and a cleaned title', () => {
    expect(s('Dentist tomorrow 5pm')).toEqual({ kind: 'appointment', category: 'health', durationMin: 60, date: '2026-12-18', time: '17:00', allDay: false, cleanTitle: 'Dentist', explicitWhen: true });
    // A keyword's usual time isn't "explicit" — it won't override a slot picked on the calendar.
    expect(s('Dinner with friends').explicitWhen).toBeUndefined();
    expect(s('Haircut on saturday at 11:30am')).toMatchObject({ kind: 'appointment', category: 'personal', date: '2026-12-19', time: '11:30' });
  });

  it('meetings: work, sensible lengths, standups repeat on weekdays', () => {
    expect(s('Team standup 10am')).toMatchObject({ kind: 'meeting', category: 'work', rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', durationMin: 15, time: '10:00', cleanTitle: 'Team standup' });
    expect(s('1:1 with Priya')).toMatchObject({ kind: 'meeting', durationMin: 30 });
    expect(s('Client review for 2 hours')).toMatchObject({ kind: 'meeting', durationMin: 120, cleanTitle: 'Client review' });
  });

  it('reads "at 5" as 5 PM and meals as their usual time', () => {
    expect(s('Coffee with Sam at 5')).toMatchObject({ category: 'social', time: '17:00', cleanTitle: 'Coffee with Sam' });
    expect(s('Dinner with friends')).toMatchObject({ category: 'social', time: '20:00', durationMin: 90 });
    // People beat places: dinner with parents is family time.
    expect(s('Dinner with parents')).toMatchObject({ category: 'family', time: '20:00' });
  });

  it('trips and festivals are all day; explicit repeats win', () => {
    // Same reading of "next friday" as the assistant (the coming Friday).
    expect(s('Goa trip next friday')).toMatchObject({ category: 'travel', allDay: true, date: '2026-12-18', cleanTitle: 'Goa trip' });
    expect(s('Yoga every monday 7am')).toMatchObject({ category: 'health', rrule: 'FREQ=WEEKLY;BYDAY=MO', time: '07:00', cleanTitle: 'Yoga' });
  });

  it('stays quiet when it has nothing to go on', () => {
    expect(s('Thing')).toEqual({});
    expect(s('x')).toEqual({});
  });
});
