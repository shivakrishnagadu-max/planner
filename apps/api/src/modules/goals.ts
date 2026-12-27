import { GoalInput, GoalPatch, MilestoneInput, MilestonePatch, StepTaskInput, atLocalTime, localDate, type Goal, type Milestone } from '@lp/shared';
import { route, uuidParam } from '../core/http';
import { buildUpdate, camel, camelAll, type Db } from '../core/db';
import { badRequest, notFound } from '../core/errors';
import { getPreferences } from './me';
import { trackRollover } from './tasks';

export async function loadGoals(db: Db, where = '', params: unknown[] = []): Promise<Goal[]> {
  const goals = camelAll<Goal>(await db.query(`SELECT * FROM goals ${where} ORDER BY (status = 'achieved'), target_date NULLS LAST, created_at`, params));
  if (!goals.length) return [];
  const ms = camelAll<Milestone>(
    await db.query(
      `SELECT m.*,
         (SELECT json_build_object('id', t.id, 'dueAt', t.due_at) FROM tasks t
          WHERE t.milestone_id = m.id AND t.status = 'pending' ORDER BY t.created_at DESC LIMIT 1) AS task
       FROM goal_milestones m WHERE m.goal_id = ANY($1::uuid[]) ORDER BY m.position, m.created_at`,
      [goals.map((g) => g.id)],
    ),
  );
  return goals.map((g) => {
    const milestones = ms.filter((m) => m.goalId === g.id);
    const progress = g.status === 'achieved' ? 1 : milestones.length ? milestones.filter((m) => m.done).length / milestones.length : 0;
    return { ...g, milestones, progress };
  });
}

async function one(db: Db, id: string): Promise<Goal> {
  const g = (await loadGoals(db, 'WHERE id = $1', [id]))[0];
  if (!g) throw notFound('Goal');
  return g;
}

route('goalsList', ['GET'], 'goals', async (ctx) => ({ data: await ctx.db((db) => loadGoals(db)) }));

route('goalsCreate', ['POST'], 'goals', async (ctx) => {
  const input = await ctx.body(GoalInput);
  const data = await ctx.db(async (db) => {
    const row = await db.one<{ id: string }>(
      `INSERT INTO goals (user_id, title, description, category, target_date, status, achieved_at, future_note)
       VALUES ($1,$2,$3,$4,$5,$6, CASE WHEN $6 = 'achieved' THEN now() END, $7) RETURNING id`,
      [ctx.user.id, input.title, input.description ?? null, input.category, input.targetDate ?? null, input.status, input.futureNote ?? null],
    );
    return one(db, row!.id);
  });
  return { status: 201, data };
});

route('goalsUpdate', ['PUT'], 'goals/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(GoalPatch);
  const data = await ctx.db(async (db) => {
    const { sql, values } = buildUpdate(input, { title: 'title', description: 'description', category: 'category', targetDate: 'target_date', status: 'status', futureNote: 'future_note' }, 2);
    const extra = input.status === 'achieved' ? ', achieved_at = coalesce(achieved_at, now())' : input.status ? ', achieved_at = NULL' : '';
    if (sql && !(await db.query(`UPDATE goals SET ${sql}${extra} WHERE id = $1 RETURNING id`, [id, ...values])).length) throw notFound('Goal');
    return one(db, id);
  });
  return { data };
});

route('goalsDelete', ['DELETE'], 'goals/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM goals WHERE id = $1 RETURNING id', [id])).length) throw notFound('Goal');
  });
});

route('milestonesCreate', ['POST'], 'goals/{id}/milestones', async (ctx) => {
  const goalId = uuidParam(ctx);
  const input = await ctx.body(MilestoneInput);
  const data = await ctx.db(async (db) => {
    await one(db, goalId);
    await db.query(
      `INSERT INTO goal_milestones (user_id, goal_id, title, due_date, done, done_at, position)
       VALUES ($1,$2,$3,$4,$5, CASE WHEN $5 THEN now() END, (SELECT coalesce(max(position), -1) + 1 FROM goal_milestones WHERE goal_id = $2))`,
      [ctx.user.id, goalId, input.title, input.dueDate ?? null, input.done],
    );
    return one(db, goalId);
  });
  return { status: 201, data };
});

route('milestonesUpdate', ['PUT'], 'milestones/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(MilestonePatch);
  const data = await ctx.db(async (db) => {
    const { sql, values } = buildUpdate(input, { title: 'title', dueDate: 'due_date', done: 'done' }, 2);
    const extra = input.done === true ? ', done_at = coalesce(done_at, now())' : input.done === false ? ', done_at = NULL' : '';
    const row = sql
      ? await db.one<{ goal_id: string }>(`UPDATE goal_milestones SET ${sql}${extra} WHERE id = $1 RETURNING goal_id`, [id, ...values])
      : await db.one<{ goal_id: string }>('SELECT goal_id FROM goal_milestones WHERE id = $1', [id]);
    if (!row) throw notFound('Milestone');
    // Finishing the step finishes the task planned for it (its reminder goes with it).
    if (input.done === true) {
      const done = await db.query<{ id: string }>("UPDATE tasks SET status = 'completed', completed_at = coalesce(completed_at, now()), title = coalesce(original_title, title), original_title = NULL, is_shrunk = false WHERE milestone_id = $1 AND status = 'pending' RETURNING id", [id]);
      if (done.length) await db.query('DELETE FROM reminders WHERE task_id = ANY($1::uuid[])', [done.map((t) => t.id)]);
    }
    if (input.title) await db.query("UPDATE tasks SET title = CASE WHEN is_shrunk THEN title ELSE $2 END, original_title = CASE WHEN is_shrunk THEN $2 END WHERE milestone_id = $1 AND status = 'pending'", [id, input.title]);
    return one(db, row.goal_id);
  });
  return { data };
});

/** Plan a step as a task — due at the end of today, or someday (no date). One pending task per step. */
route('milestonesPlan', ['POST'], 'milestones/{id}/task', async (ctx) => {
  const id = uuidParam(ctx);
  const { when } = await ctx.body(StepTaskInput);
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    const m = await db.one<{ id: string; title: string; goal_id: string; done: boolean }>('SELECT id, title, goal_id, done FROM goal_milestones WHERE id = $1', [id]);
    if (!m) throw notFound('Milestone');
    if (m.done) throw badRequest('That step is already done');
    const goal = await db.one<{ title: string }>('SELECT title FROM goals WHERE id = $1', [m.goal_id]);
    const prefs = await getPreferences(db, ctx.user.id);
    const today = localDate(new Date(), tz);
    let due: Date | null = null;
    if (when === 'today') {
      due = atLocalTime(today, prefs.dayEnd, tz);
      if (due.getTime() <= Date.now()) due = atLocalTime(today, '23:59', tz);
    }
    const existing = await db.one<{ id: string }>("SELECT id FROM tasks WHERE milestone_id = $1 AND status = 'pending' LIMIT 1", [id]);
    if (existing) {
      const countMove = await trackRollover(db, existing.id, tz);
      await db.query('UPDATE tasks SET due_at = $2 WHERE id = $1', [existing.id, due]);
      await countMove();
    } else
      await db.query("INSERT INTO tasks (user_id, title, description, due_at, milestone_id, category) VALUES ($1,$2,$3,$4,$5,'personal')", [
        ctx.user.id,
        m.title,
        goal ? `Step towards: ${goal.title}` : null,
        due,
        id,
      ]);
    return one(db, m.goal_id);
  });
  return { status: 201, data };
});

route('milestonesDelete', ['DELETE'], 'milestones/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const data = await ctx.db(async (db) => {
    const row = await db.one<{ goal_id: string }>('DELETE FROM goal_milestones WHERE id = $1 RETURNING goal_id', [id]);
    if (!row) throw notFound('Milestone');
    return one(db, row.goal_id);
  });
  return { data };
});
