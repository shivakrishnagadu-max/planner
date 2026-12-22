import { z } from 'zod';
import {
  CheckinInput,
  IsoDate,
  MoodInput,
  SleepInput,
  WaterInput,
  atLocalTime,
  dayRangeUtc,
  localDate,
  rangeUtc,
  type DailyCheckin,
  type SleepLog,
  type WaterDay,
  type WaterLog,
} from '@lp/shared';
import { route, uuidParam } from '../core/http';
import { camel, camelAll, type Db } from '../core/db';
import { badRequest, notFound } from '../core/errors';
import { getPreferences } from './me';

// ---------- water ----------
export async function logWater(db: Db, userId: string, amountMl: number, loggedAt?: string): Promise<WaterLog> {
  const row = await db.one('INSERT INTO water_logs (user_id, amount_ml, logged_at) VALUES ($1,$2,coalesce($3, now())) RETURNING id, amount_ml, logged_at', [userId, amountMl, loggedAt ?? null]);
  return camel<WaterLog>(row!);
}

export async function waterDay(db: Db, userId: string, date: string, timeZone: string): Promise<WaterDay> {
  const { start, end } = dayRangeUtc(date, timeZone);
  const logs = camelAll<WaterLog>(
    await db.query('SELECT id, amount_ml, logged_at FROM water_logs WHERE logged_at >= $1 AND logged_at < $2 ORDER BY logged_at', [start, end]),
  );
  const prefs = await getPreferences(db, userId);
  return { date, totalMl: logs.reduce((s, l) => s + l.amountMl, 0), goalMl: prefs.waterGoalMl, logs };
}

const HistoryQuery = z.object({ from: IsoDate, to: IsoDate });
function checkRange(from: string, to: string) {
  if (to < from) throw badRequest('`to` must be on or after `from`');
  if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > 400) throw badRequest('Range too large (max 400 days)');
}

route('waterCreate', ['POST'], 'health/water', async (ctx) => {
  const input = await ctx.body(WaterInput);
  return { status: 201, data: await ctx.db((db) => logWater(db, ctx.user.id, input.amountMl, input.loggedAt)) };
});

route('waterGet', ['GET'], 'health/water', async (ctx) => {
  const date = ctx.query.get('date');
  if (date) return { data: await ctx.db((db) => waterDay(db, ctx.user.id, IsoDate.parse(date), ctx.user.timezone)) };
  const q = ctx.queryAs(HistoryQuery);
  checkRange(q.from, q.to);
  const { start, end } = rangeUtc(q.from, q.to, ctx.user.timezone);
  const data = await ctx.db(async (db) => {
    const rows = await db.query<{ day: string; total: number }>(
      `SELECT to_char(logged_at AT TIME ZONE $3, 'YYYY-MM-DD') AS day, sum(amount_ml)::int AS total
       FROM water_logs WHERE logged_at >= $1 AND logged_at < $2 GROUP BY 1 ORDER BY 1`,
      [start, end, ctx.user.timezone],
    );
    const prefs = await getPreferences(db, ctx.user.id);
    return { goalMl: prefs.waterGoalMl, days: rows.map((r) => ({ date: r.day, totalMl: r.total })) };
  });
  return { data };
});

route('waterDelete', ['DELETE'], 'health/water/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM water_logs WHERE id = $1 RETURNING id', [id])).length) throw notFound('Water log');
  });
});

// ---------- sleep ----------
function toSleep(row: Record<string, unknown>, tz: string): SleepLog {
  const s = camel<Record<string, unknown>>(row);
  const bed = s.bedtime as Date;
  const wake = s.wakeTime as Date;
  return {
    id: s.id as string,
    bedtime: bed.toISOString(),
    wakeTime: wake.toISOString(),
    durationMinutes: Math.round((wake.getTime() - bed.getTime()) / 60_000),
    quality: (s.quality as number) ?? null,
    notes: (s.notes as string) ?? null,
    date: localDate(wake, tz),
  };
}

export async function logSleep(db: Db, userId: string, tz: string, input: z.infer<typeof SleepInput>): Promise<SleepLog> {
  const overlap = await db.one('SELECT id FROM sleep_logs WHERE bedtime < $2 AND wake_time > $1 LIMIT 1', [input.bedtime, input.wakeTime]);
  if (overlap) throw badRequest('This overlaps a sleep record you already logged');
  const row = await db.one(
    'INSERT INTO sleep_logs (user_id, bedtime, wake_time, quality, notes) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [userId, input.bedtime, input.wakeTime, input.quality ?? null, input.notes ?? null],
  );
  return toSleep(row!, tz);
}

export async function sleepEndingOn(db: Db, date: string, tz: string): Promise<SleepLog | null> {
  const { start, end } = dayRangeUtc(date, tz);
  const row = await db.one('SELECT * FROM sleep_logs WHERE wake_time >= $1 AND wake_time < $2 ORDER BY wake_time DESC LIMIT 1', [start, end]);
  return row ? toSleep(row, tz) : null;
}

route('sleepCreate', ['POST'], 'health/sleep', async (ctx) => {
  const input = await ctx.body(SleepInput);
  return { status: 201, data: await ctx.db((db) => logSleep(db, ctx.user.id, ctx.user.timezone, input)) };
});

route('sleepList', ['GET'], 'health/sleep', async (ctx) => {
  const q = ctx.queryAs(HistoryQuery);
  checkRange(q.from, q.to);
  const { start, end } = rangeUtc(q.from, q.to, ctx.user.timezone);
  const data = await ctx.db(async (db) =>
    (await db.query('SELECT * FROM sleep_logs WHERE wake_time >= $1 AND wake_time < $2 ORDER BY wake_time DESC', [start, end])).map((r) =>
      toSleep(r, ctx.user.timezone),
    ),
  );
  return { data };
});

route('sleepUpdate', ['PUT'], 'health/sleep/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(SleepInput);
  const data = await ctx.db(async (db) => {
    const overlap = await db.one('SELECT id FROM sleep_logs WHERE id <> $3 AND bedtime < $2 AND wake_time > $1 LIMIT 1', [input.bedtime, input.wakeTime, id]);
    if (overlap) throw badRequest('This overlaps another sleep record');
    const row = await db.one(
      'UPDATE sleep_logs SET bedtime = $2, wake_time = $3, quality = $4, notes = $5 WHERE id = $1 RETURNING *',
      [id, input.bedtime, input.wakeTime, input.quality ?? null, input.notes ?? null],
    );
    if (!row) throw notFound('Sleep log');
    return toSleep(row, ctx.user.timezone);
  });
  return { data };
});

route('sleepDelete', ['DELETE'], 'health/sleep/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM sleep_logs WHERE id = $1 RETURNING id', [id])).length) throw notFound('Sleep log');
  });
});

// ---------- mood ----------
route('moodCreate', ['POST'], 'health/mood', async (ctx) => {
  const input = await ctx.body(MoodInput);
  const data = await ctx.db(async (db) =>
    camel((await db.one('INSERT INTO mood_entries (user_id, mood, note, logged_at) VALUES ($1,$2,$3,coalesce($4, now())) RETURNING *', [ctx.user.id, input.mood, input.note ?? null, input.loggedAt ?? null]))!),
  );
  return { status: 201, data };
});

route('moodList', ['GET'], 'health/mood', async (ctx) => {
  const q = ctx.queryAs(HistoryQuery);
  checkRange(q.from, q.to);
  const { start, end } = rangeUtc(q.from, q.to, ctx.user.timezone);
  const data = await ctx.db(async (db) => camelAll(await db.query('SELECT * FROM mood_entries WHERE logged_at >= $1 AND logged_at < $2 ORDER BY logged_at', [start, end])));
  return { data };
});

route('moodDelete', ['DELETE'], 'health/mood/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM mood_entries WHERE id = $1 RETURNING id', [id])).length) throw notFound('Mood entry');
  });
});

/**
 * One-tap daily mood: replaces any mood already logged on that local date, so the day has exactly
 * one. Today's entry is stamped now; a past day's at local noon. `mood: null` clears the day.
 */
const MoodDayInput = z.object({ date: IsoDate, mood: z.number().int().min(1).max(5).nullable() });
route('moodDay', ['PUT'], 'health/mood/day', async (ctx) => {
  const input = await ctx.body(MoodDayInput);
  const tz = ctx.user.timezone;
  const today = localDate(new Date(), tz);
  if (input.date > today) throw badRequest("You can't check in for a future day");
  const data = await ctx.db(async (db) => {
    const { start, end } = dayRangeUtc(input.date, tz);
    await db.query('DELETE FROM mood_entries WHERE logged_at >= $1 AND logged_at < $2', [start, end]);
    if (input.mood === null) return null;
    const at = input.date === today ? new Date() : atLocalTime(input.date, '12:00', tz);
    return camel((await db.one('INSERT INTO mood_entries (user_id, mood, logged_at) VALUES ($1,$2,$3) RETURNING *', [ctx.user.id, input.mood, at]))!);
  });
  return { data };
});

// ---------- daily check-ins (morning sleep tap) ----------
export async function getCheckin(db: Db, date: string): Promise<DailyCheckin> {
  const row = await db.one<{ sleep: number | null }>('SELECT sleep FROM daily_checkins WHERE checkin_date = $1', [date]);
  return { date, sleep: row?.sleep ?? null };
}

route('checkinGet', ['GET'], 'checkins', async (ctx) => {
  const date = IsoDate.parse(ctx.query.get('date') ?? localDate(new Date(), ctx.user.timezone));
  return { data: await ctx.db((db) => getCheckin(db, date)) };
});

route('checkinPut', ['PUT'], 'checkins', async (ctx) => {
  const input = await ctx.body(CheckinInput);
  if (input.date > localDate(new Date(), ctx.user.timezone)) throw badRequest("You can't check in for a future day");
  const data = await ctx.db(async (db) => {
    await db.query(
      `INSERT INTO daily_checkins (user_id, checkin_date, sleep) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, checkin_date) DO UPDATE SET sleep = EXCLUDED.sleep`,
      [ctx.user.id, input.date, input.sleep],
    );
    return getCheckin(db, input.date);
  });
  return { data };
});
