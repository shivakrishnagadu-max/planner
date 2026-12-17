import { z } from 'zod';
import { IsoDate, TaskInput, TaskPatch, dayRangeUtc, atLocalTime, freeSlots, type Task } from '@lp/shared';
import { route, uuidParam } from '../core/http';
import { buildUpdate, camel, camelAll, type Db } from '../core/db';
import { notFound } from '../core/errors';
import { eventOccurrences } from './calendar';
import { getPreferences } from './me';

const COLS = {
  title: 'title',
  description: 'description',
  priority: 'priority',
  category: 'category',
  dueAt: 'due_at',
  estimateMinutes: 'estimate_minutes',
  scheduledStart: 'scheduled_start',
  isTopPriority: 'is_top_priority',
  status: 'status',
};

export async function createTask(db: Db, userId: string, input: TaskInput): Promise<Task> {
  const row = await db.one(
    `INSERT INTO tasks (user_id, title, description, priority, category, due_at, estimate_minutes, scheduled_start, is_top_priority, status, completed_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, CASE WHEN $10 = 'completed' THEN now() END) RETURNING *`,
    [userId, input.title, input.description ?? null, input.priority, input.category, input.dueAt ?? null, input.estimateMinutes ?? null, input.scheduledStart ?? null, input.isTopPriority, input.status],
  );
  return camel<Task>(row!);
}

export async function findDuplicateTask(db: Db, title: string) {
  return db.one<{ id: string; title: string }>(
    "SELECT id, title FROM tasks WHERE lower(title) = lower($1) AND status = 'pending' LIMIT 1",
    [title],
  );
}

export async function pendingTasks(db: Db, limit = 50): Promise<Task[]> {
  return camelAll<Task>(
    await db.query(
      `SELECT * FROM tasks WHERE status = 'pending'
       ORDER BY is_top_priority DESC,
         CASE priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END DESC,
         due_at NULLS LAST, created_at
       LIMIT $1`,
      [limit],
    ),
  );
}

const ListQuery = z.object({
  status: z.enum(['pending', 'completed', 'all']).default('all'),
  date: IsoDate.optional(), // tasks due, scheduled or completed on this local date
  q: z.string().max(100).optional(),
  category: z.string().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(100),
});

route('tasksList', ['GET'], 'tasks', async (ctx) => {
  const q = ctx.queryAs(ListQuery);
  const where: string[] = [];
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (q.status !== 'all') where.push(`status = ${p(q.status)}`);
  if (q.category) where.push(`category = ${p(q.category)}`);
  if (q.q) where.push(`(title ILIKE ${p(`%${q.q}%`)} OR description ILIKE $${params.length})`);
  if (q.date) {
    const { start, end } = dayRangeUtc(q.date, ctx.user.timezone);
    const s = p(start);
    const e = p(end);
    where.push(
      `((due_at >= ${s} AND due_at < ${e}) OR (scheduled_start >= ${s} AND scheduled_start < ${e}) OR (completed_at >= ${s} AND completed_at < ${e})
        OR (status = 'pending' AND due_at < ${s}))`,
    );
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const result = await ctx.db(async (db) => {
    const total = (await db.one<{ n: number }>(`SELECT count(*)::int AS n FROM tasks ${w}`, params))!.n;
    const rows = await db.query(
      `SELECT * FROM tasks ${w}
       ORDER BY (status = 'completed'), is_top_priority DESC,
         CASE priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END DESC,
         coalesce(scheduled_start, due_at) NULLS LAST, created_at DESC
       LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`,
      params,
    );
    return { total, items: camelAll<Task>(rows) };
  });
  return { data: result.items, meta: { page: q.page, pageSize: q.pageSize, total: result.total } };
});

route('tasksCreate', ['POST'], 'tasks', async (ctx) => {
  const input = await ctx.body(TaskInput);
  return { status: 201, data: await ctx.db((db) => createTask(db, ctx.user.id, input)) };
});

route('tasksUpdate', ['PUT'], 'tasks/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(TaskPatch);
  const data = await ctx.db(async (db) => {
    const { sql, values } = buildUpdate(input, COLS, 2);
    const extra =
      input.status === 'completed'
        ? ', completed_at = coalesce(completed_at, now())'
        : input.status === 'pending'
          ? ', completed_at = NULL'
          : '';
    const row = sql
      ? await db.one(`UPDATE tasks SET ${sql}${extra} WHERE id = $1 RETURNING *`, [id, ...values])
      : await db.one('SELECT * FROM tasks WHERE id = $1', [id]);
    if (!row) throw notFound('Task');
    return camel<Task>(row);
  });
  return { data };
});

route('tasksDelete', ['DELETE'], 'tasks/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    const r = await db.query('DELETE FROM tasks WHERE id = $1 RETURNING id', [id]);
    if (!r.length) throw notFound('Task');
  });
});

/** Daily statistics: completion and remaining free time inside the user's day window. */
route('tasksStats', ['GET'], 'tasks/stats', async (ctx) => {
  const date = IsoDate.parse(ctx.query.get('date'));
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    const { start, end } = dayRangeUtc(date, tz);
    const prefs = await getPreferences(db, ctx.user.id);
    const counts = (await db.one<{ completed: number; pending: number; scheduled_minutes: number }>(
      `SELECT
         count(*) FILTER (WHERE completed_at >= $1 AND completed_at < $2)::int AS completed,
         count(*) FILTER (WHERE status = 'pending' AND (due_at < $2 OR scheduled_start < $2))::int AS pending,
         coalesce(sum(estimate_minutes) FILTER (WHERE status = 'pending' AND scheduled_start >= $1 AND scheduled_start < $2), 0)::int AS scheduled_minutes
       FROM tasks`,
      [start, end],
    ))!;
    const ws = atLocalTime(date, prefs.dayStart, tz);
    const we = atLocalTime(date, prefs.dayEnd, tz);
    const events = (await eventOccurrences(db, tz, start, end, { withPhotos: false })).filter((e) => !e.allDay);
    const scheduled = camelAll<Task>(
      await db.query("SELECT * FROM tasks WHERE status = 'pending' AND scheduled_start >= $1 AND scheduled_start < $2", [start, end]),
    );
    const busy = [
      ...events.map((e) => ({ start: new Date(e.occurrenceStart), end: new Date(e.occurrenceEnd) })),
      ...scheduled.map((t) => ({ start: new Date(t.scheduledStart!), end: new Date(new Date(t.scheduledStart!).getTime() + (t.estimateMinutes ?? 30) * 60_000) })),
    ];
    const free = freeSlots(ws, we, busy);
    return {
      date,
      completed: counts.completed,
      pending: counts.pending,
      scheduledMinutes: counts.scheduled_minutes,
      freeMinutes: Math.round(free.reduce((s, f) => s + (f.end.getTime() - f.start.getTime()), 0) / 60_000),
      freeSlots: free.map((f) => ({ start: f.start.toISOString(), end: f.end.toISOString() })),
    };
  });
  return { data };
});
