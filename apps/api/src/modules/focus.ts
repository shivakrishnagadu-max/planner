/**
 * Focus zone — saved focus sessions. The timer itself runs in the browser (it has to keep
 * ticking and chiming while you work); a session is saved once, when it ends, with only the
 * focus minutes actually spent.
 */
import { z } from 'zod';
import { FocusSessionInput, IsoDate, dayRangeUtc, localDate, type FocusDay, type FocusDaySummary, type FocusSession } from '@lp/shared';
import { route } from '../core/http';
import { camelAll, type Db } from '../core/db';
import { badRequest, notFound } from '../core/errors';

const SELECT = `SELECT f.id, f.task_id, t.title AS task_title, f.technique, f.planned_minutes, f.focused_minutes,
                       f.completed, f.started_at, f.ended_at
                FROM focus_sessions f LEFT JOIN tasks t ON t.id = f.task_id`;

async function day(db: Db, date: string, tz: string): Promise<FocusDay> {
  const { start, end } = dayRangeUtc(date, tz);
  const sessions = camelAll<FocusSession>(await db.query(`${SELECT} WHERE f.started_at >= $1 AND f.started_at < $2 ORDER BY f.started_at`, [start, end]));
  return {
    date,
    sessions,
    focusedMinutes: sessions.reduce((s, x) => s + x.focusedMinutes, 0),
    completed: sessions.filter((x) => x.completed).length,
  };
}

route('focusDay', ['GET'], 'focus', async (ctx) => {
  const q = ctx.queryAs(z.object({ date: IsoDate.optional() }));
  const tz = ctx.user.timezone;
  return { data: await ctx.db((db) => day(db, q.date ?? localDate(new Date(), tz), tz)) };
});

/** Per-day totals for a date range (at most 62 days), e.g. the week of plants grown. */
route('focusDays', ['GET'], 'focus/days', async (ctx) => {
  const q = ctx.queryAs(z.object({ from: IsoDate, to: IsoDate }));
  if (q.to < q.from) throw badRequest('to must be on or after from');
  const tz = ctx.user.timezone;
  const { start } = dayRangeUtc(q.from, tz);
  const { end } = dayRangeUtc(q.to, tz);
  if (end.getTime() - start.getTime() > 63 * 86_400_000) throw badRequest('At most 62 days at a time');
  const rows = await ctx.db((db) =>
    db.query<{ date: string; focused_minutes: number; sessions: number; completed: number; plants: number }>(
      `SELECT to_char((started_at AT TIME ZONE $3)::date, 'YYYY-MM-DD') AS date,
              sum(focused_minutes)::int AS focused_minutes, count(*)::int AS sessions,
              count(*) FILTER (WHERE completed)::int AS completed,
              count(*) FILTER (WHERE completed AND technique = 'plant')::int AS plants
       FROM focus_sessions WHERE started_at >= $1 AND started_at < $2 GROUP BY 1 ORDER BY 1`,
      [start, end, tz],
    ),
  );
  const data: FocusDaySummary[] = rows.map((r) => ({ date: r.date, focusedMinutes: r.focused_minutes, sessions: r.sessions, completed: r.completed, plants: r.plants }));
  return { data };
});

route('focusSave', ['POST'], 'focus/sessions', async (ctx) => {
  const input = await ctx.body(FocusSessionInput);
  const started = new Date(input.startedAt);
  const now = Date.now();
  // Never record time that didn't happen: no future starts, and no more focus than the clock allows.
  if (started.getTime() > now + 60_000) throw badRequest('A focus session cannot start in the future');
  if (input.focusedMinutes > Math.ceil((now - started.getTime()) / 60_000) + 1) throw badRequest('More focus minutes than time since the session started');
  if (input.focusedMinutes > input.plannedMinutes) throw badRequest('Focused minutes are more than the session planned');
  const data = await ctx.db(async (db) => {
    if (input.taskId && !(await db.one('SELECT id FROM tasks WHERE id = $1', [input.taskId]))) throw notFound('Task');
    const row = await db.one<{ id: string }>(
      `INSERT INTO focus_sessions (user_id, task_id, technique, planned_minutes, focused_minutes, completed, started_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [ctx.user.id, input.taskId ?? null, input.technique, input.plannedMinutes, input.focusedMinutes, input.completed, started],
    );
    return camelAll<FocusSession>(await db.query(`${SELECT} WHERE f.id = $1`, [row!.id]))[0]!;
  });
  return { status: 201, data };
});
