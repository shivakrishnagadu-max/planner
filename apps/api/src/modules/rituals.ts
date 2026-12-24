/**
 * Track rituals — the data behind the Track cards: glasses of water, breathing/meditation
 * minutes, hours slept (the moon), meals eaten on time, and walking/exercise minutes.
 * Everything is logged per local date, so you can fill in yesterday too.
 */
import { z } from 'zod';
import {
  IsoDate,
  RitualMealInput,
  RitualMinutesInput,
  RitualSettingsInput,
  RitualSleepInput,
  RitualSleepWindowInput,
  RitualUndoInput,
  RitualWaterInput,
  addDays,
  atLocalTime,
  dayRangeUtc,
  glassesFor,
  localDate,
  localTime,
  type RitualsDay,
} from '@lp/shared';
import { route } from '../core/http';
import { buildUpdate, type Db } from '../core/db';
import { badRequest } from '../core/errors';
import { getPreferences } from './me';

const ON_TIME_MINUTES = 45;
const MEALS = ['breakfast', 'lunch', 'dinner'] as const;

/** When to stamp a log: now for today, midday for a past day. */
function stampFor(date: string, tz: string) {
  const today = localDate(new Date(), tz);
  if (date > today) throw badRequest("That day hasn't happened yet");
  return date === today ? new Date() : atLocalTime(date, '12:00', tz);
}

const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export async function ritualsDay(db: Db, userId: string, date: string, tz: string): Promise<RitualsDay> {
  const prefs = await getPreferences(db, userId);
  const p = (await db.one<{ breakfast_at: string; lunch_at: string; dinner_at: string; move_goal_minutes: number }>(
    'SELECT breakfast_at, lunch_at, dinner_at, move_goal_minutes FROM user_preferences WHERE user_id = $1',
    [userId],
  )) ?? { breakfast_at: '08:30', lunch_at: '13:00', dinner_at: '20:00', move_goal_minutes: 30 };
  const { start, end } = dayRangeUtc(date, tz);

  const water = (await db.one<{ total: number }>('SELECT coalesce(sum(amount_ml), 0)::int AS total FROM water_logs WHERE logged_at >= $1 AND logged_at < $2', [start, end]))!.total;
  const acts = await db.query<{ kind: string; minutes: number; n: number }>(
    'SELECT kind, sum(minutes)::int AS minutes, count(*)::int AS n FROM activity_logs WHERE log_date = $1 GROUP BY kind',
    [date],
  );
  const act = (k: string) => acts.find((a) => a.kind === k);

  const weekFrom = addDays(date, -6);
  const sleepRows = await db.query<{ d: string; m: number | null }>(
    "SELECT to_char(checkin_date, 'YYYY-MM-DD') AS d, sleep_minutes AS m FROM daily_checkins WHERE checkin_date BETWEEN $1 AND $2",
    [weekFrom, date],
  );
  // Exact nights (bed → wake) logged in the sleep log win over plain hours.
  const span = dayRangeUtc(weekFrom, tz).start;
  const nights = await db.query<{ bedtime: Date; wake_time: Date }>('SELECT bedtime, wake_time FROM sleep_logs WHERE wake_time >= $1 AND wake_time < $2 ORDER BY wake_time', [span, end]);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(weekFrom, i);
    const night = [...nights].reverse().find((n) => localDate(n.wake_time, tz) === d);
    if (night)
      return { date: d, minutes: Math.round((night.wake_time.getTime() - night.bedtime.getTime()) / 60_000), bed: localTime(night.bedtime, tz), wake: localTime(night.wake_time, tz) };
    return { date: d, minutes: sleepRows.find((r) => r.d === d)?.m ?? null, bed: null, wake: null };
  });

  const meals = await db.query<{ meal: string; eaten_at: Date }>('SELECT meal, eaten_at FROM meal_logs WHERE log_date = $1', [date]);
  const targets: Record<string, string> = { breakfast: p.breakfast_at.slice(0, 5), lunch: p.lunch_at.slice(0, 5), dinner: p.dinner_at.slice(0, 5) };

  return {
    date,
    water: {
      glasses: Math.round(water / prefs.glassMl),
      goalGlasses: glassesFor(prefs.waterGoalMl, prefs.glassMl),
      glassMl: prefs.glassMl,
      totalMl: water,
      goalMl: prefs.waterGoalMl,
      goalAuto: prefs.waterGoalAuto,
    },
    meditation: {
      minutes: act('meditation')?.minutes ?? 0,
      sessions: act('meditation')?.n ?? 0,
    },
    sleep: {
      minutes: week[6]!.minutes,
      bed: week[6]!.bed,
      wake: week[6]!.wake,
      week,
    },
    meals: MEALS.map((meal) => {
      const row = meals.find((m) => m.meal === meal);
      const eatenAt = row ? row.eaten_at.toISOString() : null;
      const onTime = row ? Math.abs(minutesOf(localTime(row.eaten_at, tz)) - minutesOf(targets[meal]!)) <= ON_TIME_MINUTES : null;
      return { meal, target: targets[meal]!, eatenAt, onTime };
    }),
    move: { walk: act('walk')?.minutes ?? 0, exercise: act('exercise')?.minutes ?? 0, goal: p.move_goal_minutes },
  };
}

route('ritualsGet', ['GET'], 'rituals', async (ctx) => {
  const tz = ctx.user.timezone;
  const date = IsoDate.parse(ctx.query.get('date') ?? localDate(new Date(), tz));
  return { data: await ctx.db((db) => ritualsDay(db, ctx.user.id, date, tz)) };
});

/** + a glass, or take the last one back. */
route('ritualsWater', ['POST'], 'rituals/water', async (ctx) => {
  const input = await ctx.body(RitualWaterInput);
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    if (input.delta === 1) {
      const { glassMl } = await getPreferences(db, ctx.user.id);
      await db.query('INSERT INTO water_logs (user_id, amount_ml, logged_at) VALUES ($1,$2,$3)', [ctx.user.id, glassMl, stampFor(input.date, tz)]);
    } else {
      const { start, end } = dayRangeUtc(input.date, tz);
      await db.query('DELETE FROM water_logs WHERE id = (SELECT id FROM water_logs WHERE logged_at >= $1 AND logged_at < $2 ORDER BY logged_at DESC LIMIT 1)', [start, end]);
    }
    return ritualsDay(db, ctx.user.id, input.date, tz);
  });
  return { data };
});

route('ritualsMinutes', ['POST'], 'rituals/minutes', async (ctx) => {
  const input = await ctx.body(RitualMinutesInput);
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    await db.query('INSERT INTO activity_logs (user_id, kind, minutes, log_date, logged_at) VALUES ($1,$2,$3,$4,$5)', [ctx.user.id, input.kind, input.minutes, input.date, stampFor(input.date, tz)]);
    return ritualsDay(db, ctx.user.id, input.date, tz);
  });
  return { data };
});

/** Undo the most recent log of a kind on that day. */
route('ritualsUndo', ['POST'], 'rituals/minutes/undo', async (ctx) => {
  const input = await ctx.body(RitualUndoInput);
  const data = await ctx.db(async (db) => {
    const kinds = input.kind === 'move' ? ['walk', 'exercise'] : [input.kind];
    await db.query('DELETE FROM activity_logs WHERE id = (SELECT id FROM activity_logs WHERE log_date = $1 AND kind = ANY($2) ORDER BY logged_at DESC LIMIT 1)', [input.date, kinds]);
    return ritualsDay(db, ctx.user.id, input.date, ctx.user.timezone);
  });
  return { data };
});

route('ritualsSleep', ['PUT'], 'rituals/sleep', async (ctx) => {
  const input = await ctx.body(RitualSleepInput);
  const tz = ctx.user.timezone;
  if (input.date > localDate(new Date(), tz)) throw badRequest("That day hasn't happened yet");
  const data = await ctx.db(async (db) => {
    await db.query(
      `INSERT INTO daily_checkins (user_id, checkin_date, sleep_minutes) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, checkin_date) DO UPDATE SET sleep_minutes = EXCLUDED.sleep_minutes`,
      [ctx.user.id, input.date, input.minutes],
    );
    return ritualsDay(db, ctx.user.id, input.date, tz);
  });
  return { data };
});

/**
 * The 24-hour clock: bedtime and wake-up for the night ending on `date`. Stored as one sleep-log
 * record for that night (so the diary gets exact times), plus the hours on the day's check-in.
 */
route('ritualsSleepWindow', ['PUT'], 'rituals/sleep-window', async (ctx) => {
  const input = await ctx.body(RitualSleepWindowInput);
  const tz = ctx.user.timezone;
  if (input.date > localDate(new Date(), tz)) throw badRequest("That night hasn't happened yet");
  const data = await ctx.db(async (db) => {
    const { start, end } = dayRangeUtc(input.date, tz);
    await db.query('DELETE FROM sleep_logs WHERE wake_time >= $1 AND wake_time < $2', [start, end]);
    let minutes: number | null = null;
    if (input.bed && input.wake) {
      const wakeAt = atLocalTime(input.date, input.wake, tz);
      // Bedtime later on the clock than wake-up means the evening before ("11 PM → 6:30 AM").
      const bedAt = atLocalTime(minutesOf(input.bed) >= minutesOf(input.wake) ? addDays(input.date, -1) : input.date, input.bed, tz);
      minutes = Math.round((wakeAt.getTime() - bedAt.getTime()) / 60_000);
      if (minutes <= 0 || minutes > 20 * 60) throw badRequest('Pick a bedtime before your wake-up time');
      if (input.date === localDate(new Date(), tz) && wakeAt.getTime() > Date.now() + 15 * 60_000) throw badRequest("You haven't woken up yet at that time — pick an earlier wake-up");
      const overlap = await db.one('SELECT id FROM sleep_logs WHERE bedtime < $2 AND wake_time > $1 LIMIT 1', [bedAt, wakeAt]);
      if (overlap) throw badRequest('That overlaps another night you logged');
      await db.query('INSERT INTO sleep_logs (user_id, bedtime, wake_time) VALUES ($1,$2,$3)', [ctx.user.id, bedAt, wakeAt]);
    }
    await db.query(
      `INSERT INTO daily_checkins (user_id, checkin_date, sleep_minutes) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, checkin_date) DO UPDATE SET sleep_minutes = EXCLUDED.sleep_minutes`,
      [ctx.user.id, input.date, minutes],
    );
    return ritualsDay(db, ctx.user.id, input.date, tz);
  });
  return { data };
});

route('ritualsMeal', ['PUT'], 'rituals/meal', async (ctx) => {
  const input = await ctx.body(RitualMealInput);
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    if (input.eaten) {
      // A past day is logged at the target time ("I ate it, roughly when I meant to").
      const today = localDate(new Date(), tz);
      let at = stampFor(input.date, tz);
      if (input.date !== today) {
        // input.meal is one of three validated enum values, so the column name is safe.
        const t = await db.one<{ t: string }>(`SELECT ${input.meal}_at::text AS t FROM user_preferences WHERE user_id = $1`, [ctx.user.id]);
        at = atLocalTime(input.date, (t?.t ?? '12:00').slice(0, 5), tz);
      }
      await db.query(
        `INSERT INTO meal_logs (user_id, log_date, meal, eaten_at) VALUES ($1,$2,$3,$4)
         ON CONFLICT (user_id, log_date, meal) DO UPDATE SET eaten_at = EXCLUDED.eaten_at`,
        [ctx.user.id, input.date, input.meal, at],
      );
    } else await db.query('DELETE FROM meal_logs WHERE log_date = $1 AND meal = $2', [input.date, input.meal]);
    return ritualsDay(db, ctx.user.id, input.date, tz);
  });
  return { data };
});

route('ritualsSettings', ['PUT'], 'rituals/settings', async (ctx) => {
  const input = await ctx.body(RitualSettingsInput);
  const date = z.string().optional().parse(ctx.query.get('date') ?? undefined);
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    const { sql, values } = buildUpdate(input, { breakfastAt: 'breakfast_at', lunchAt: 'lunch_at', dinnerAt: 'dinner_at', moveGoalMinutes: 'move_goal_minutes' }, 2);
    if (sql) await db.query(`UPDATE user_preferences SET ${sql} WHERE user_id = $1`, [ctx.user.id, ...values]);
    return ritualsDay(db, ctx.user.id, date && IsoDate.safeParse(date).success ? date : localDate(new Date(), tz), tz);
  });
  return { data };
});
