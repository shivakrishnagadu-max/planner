import { z } from 'zod';
import { HabitInput, HabitLogInput, HabitPatch, IsoDate, ShrinkInput, addDays, completeCue, completionRate, computeStreak, localDate, type Cue, type Habit } from '@lp/shared';
import { route, uuidParam } from '../core/http';
import { buildUpdate, type Db } from '../core/db';
import { badRequest, notFound } from '../core/errors';

type Row = {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
  frequency: Habit['frequency'];
  target_per_week: number | null;
  days_of_week: number[] | null;
  archived: boolean;
  created_at: Date;
  cue_type: Habit['cueType'];
  anchor_routine: string | null;
  cue_time: string | null;
  day_period: Habit['dayPeriod'];
  is_shrunk: boolean;
  original_name: string | null;
};

/** Habits with completion dates in [from, to] and streaks computed up to `today`. */
export async function habitsWithProgress(db: Db, today: string, from: string, to: string, includeArchived = false): Promise<Habit[]> {
  const rows = await db.query<Row>(`SELECT * FROM habits ${includeArchived ? '' : 'WHERE NOT archived'} ORDER BY created_at`);
  if (!rows.length) return [];
  const histFrom = addDays(today, -400) < from ? addDays(today, -400) : from;
  const logs = await db.query<{ habit_id: string; log_date: string }>(
    'SELECT habit_id, log_date FROM habit_logs WHERE log_date >= $1 AND log_date <= $2',
    [histFrom, to > today ? to : today],
  );
  const byHabit = new Map<string, string[]>();
  for (const l of logs) byHabit.set(l.habit_id, [...(byHabit.get(l.habit_id) ?? []), l.log_date]);
  return rows.map((r) => {
    const rule = { frequency: r.frequency, targetPerWeek: r.target_per_week, daysOfWeek: r.days_of_week };
    const dates = byHabit.get(r.id) ?? [];
    return {
      id: r.id,
      name: r.name,
      icon: r.icon,
      color: r.color,
      frequency: r.frequency,
      targetPerWeek: r.target_per_week,
      daysOfWeek: r.days_of_week,
      archived: r.archived,
      createdAt: r.created_at.toISOString(),
      cueType: r.cue_type,
      anchorRoutine: r.anchor_routine,
      cueTime: r.cue_time,
      dayPeriod: r.day_period,
      isShrunk: r.is_shrunk,
      originalName: r.original_name,
      doneDates: dates.filter((d) => d >= from && d <= to).sort(),
      streak: computeStreak(rule, dates, today),
      rate30: completionRate(rule, dates, addDays(today, -29), today),
    };
  });
}

function validateRule(input: { frequency?: string; daysOfWeek?: number[] | null; targetPerWeek?: number | null }) {
  if (input.frequency === 'custom' && !input.daysOfWeek?.length) throw badRequest('Pick at least one day for a custom habit');
}

const ListQuery = z.object({ from: IsoDate.optional(), to: IsoDate.optional(), archived: z.enum(['true', 'false']).default('false') });

route('habitsList', ['GET'], 'habits', async (ctx) => {
  const q = ctx.queryAs(ListQuery);
  const today = localDate(new Date(), ctx.user.timezone);
  const from = q.from ?? addDays(today, -27);
  const to = q.to ?? today;
  if (to < from) throw badRequest('`to` must be on or after `from`');
  return { data: await ctx.db((db) => habitsWithProgress(db, today, from, to, q.archived === 'true')) };
});

async function oneHabit(db: Db, tz: string, id: string): Promise<Habit> {
  const today = localDate(new Date(), tz);
  const h = (await habitsWithProgress(db, today, addDays(today, -27), today, true)).find((x) => x.id === id);
  if (!h) throw notFound('Habit');
  return h;
}

export async function createHabit(db: Db, userId: string, tz: string, input: HabitInput): Promise<Habit> {
  const cue = completeCue(input);
  const row = await db.one<{ id: string }>(
    `INSERT INTO habits (user_id, name, icon, color, frequency, target_per_week, days_of_week, cue_type, anchor_routine, cue_time, day_period)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [userId, input.name, input.icon ?? null, input.color ?? null, input.frequency, input.frequency === 'weekly' ? (input.targetPerWeek ?? 3) : null, input.frequency === 'custom' ? input.daysOfWeek : null, cue.cueType, cue.anchorRoutine, cue.cueTime, cue.dayPeriod],
  );
  return oneHabit(db, tz, row!.id);
}

export async function findDuplicateHabit(db: Db, name: string) {
  return db.one<{ id: string; name: string }>('SELECT id, name FROM habits WHERE NOT archived AND (lower(name) = lower($1) OR lower(original_name) = lower($1)) LIMIT 1', [name]);
}

route('habitsCreate', ['POST'], 'habits', async (ctx) => {
  const input = await ctx.body(HabitInput);
  validateRule(input);
  return { status: 201, data: await ctx.db((db) => createHabit(db, ctx.user.id, ctx.user.timezone, input)) };
});

route('habitsUpdate', ['PUT'], 'habits/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(HabitPatch);
  validateRule(input);
  const data = await ctx.db(async (db) => {
    // A new cue replaces the old one as a whole, so a habit never keeps both a routine and a time.
    if (input.cueType || input.anchorRoutine !== undefined || input.cueTime !== undefined) {
      const cur = await db.one<{ cue_type: Cue['cueType']; anchor_routine: string | null; cue_time: string | null }>('SELECT cue_type, anchor_routine, cue_time FROM habits WHERE id = $1', [id]);
      if (!cur) throw notFound('Habit');
      Object.assign(
        input,
        completeCue({
          cueType: input.cueType ?? cur.cue_type,
          anchorRoutine: input.anchorRoutine === undefined ? cur.anchor_routine : input.anchorRoutine,
          cueTime: input.cueTime === undefined ? cur.cue_time : input.cueTime,
          dayPeriod: input.dayPeriod,
        }),
      );
    }
    const { sql, values } = buildUpdate(
      input,
      { name: 'name', icon: 'icon', color: 'color', frequency: 'frequency', targetPerWeek: 'target_per_week', daysOfWeek: 'days_of_week', archived: 'archived', cueType: 'cue_type', anchorRoutine: 'anchor_routine', cueTime: 'cue_time', dayPeriod: 'day_period' },
      2,
    );
    if (sql && !(await db.query(`UPDATE habits SET ${sql} WHERE id = $1 RETURNING id`, [id, ...values])).length) throw notFound('Habit');
    return oneHabit(db, ctx.user.timezone, id);
  });
  return { data };
});

/** Use a 2-minute version of the habit until it feels easy again (the full name is kept). */
route('habitsShrink', ['POST'], 'habits/{id}/shrink', async (ctx) => {
  const id = uuidParam(ctx);
  const { step } = await ctx.body(ShrinkInput);
  const data = await ctx.db(async (db) => {
    const r = await db.query('UPDATE habits SET original_name = CASE WHEN is_shrunk THEN original_name ELSE name END, name = $2, is_shrunk = true WHERE id = $1 RETURNING id', [id, step]);
    if (!r.length) throw notFound('Habit');
    return oneHabit(db, ctx.user.timezone, id);
  });
  return { data };
});

route('habitsRestore', ['POST'], 'habits/{id}/restore', async (ctx) => {
  const id = uuidParam(ctx);
  const data = await ctx.db(async (db) => {
    await db.query('UPDATE habits SET name = original_name, original_name = NULL, is_shrunk = false WHERE id = $1 AND is_shrunk', [id]);
    return oneHabit(db, ctx.user.timezone, id);
  });
  return { data };
});

route('habitsDelete', ['DELETE'], 'habits/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM habits WHERE id = $1 RETURNING id', [id])).length) throw notFound('Habit');
  });
});

/** Mark a habit done / not done for a date (idempotent). */
route('habitsLog', ['POST'], 'habits/{id}/logs', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(HabitLogInput);
  const today = localDate(new Date(), ctx.user.timezone);
  if (input.date > today) throw badRequest("You can't complete a habit in the future");
  const data = await ctx.db(async (db) => {
    if (!(await db.one('SELECT id FROM habits WHERE id = $1', [id]))) throw notFound('Habit');
    if (input.done) {
      await db.query('INSERT INTO habit_logs (user_id, habit_id, log_date) VALUES ($1,$2,$3) ON CONFLICT (habit_id, log_date) DO NOTHING', [ctx.user.id, id, input.date]);
    } else {
      await db.query('DELETE FROM habit_logs WHERE habit_id = $1 AND log_date = $2', [id, input.date]);
    }
    return (await habitsWithProgress(db, today, addDays(today, -27), today, true)).find((h) => h.id === id);
  });
  return { data };
});
