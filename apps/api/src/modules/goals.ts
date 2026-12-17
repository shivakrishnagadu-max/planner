import { GoalInput, GoalPatch, MilestoneInput, MilestonePatch, type Goal, type Milestone } from '@lp/shared';
import { route, uuidParam } from '../core/http';
import { buildUpdate, camel, camelAll, type Db } from '../core/db';
import { notFound } from '../core/errors';

export async function loadGoals(db: Db, where = '', params: unknown[] = []): Promise<Goal[]> {
  const goals = camelAll<Goal>(await db.query(`SELECT * FROM goals ${where} ORDER BY (status = 'achieved'), target_date NULLS LAST, created_at`, params));
  if (!goals.length) return [];
  const ms = camelAll<Milestone>(
    await db.query('SELECT * FROM goal_milestones WHERE goal_id = ANY($1::uuid[]) ORDER BY position, created_at', [goals.map((g) => g.id)]),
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
      `INSERT INTO goals (user_id, title, description, category, target_date, status, achieved_at)
       VALUES ($1,$2,$3,$4,$5,$6, CASE WHEN $6 = 'achieved' THEN now() END) RETURNING id`,
      [ctx.user.id, input.title, input.description ?? null, input.category, input.targetDate ?? null, input.status],
    );
    return one(db, row!.id);
  });
  return { status: 201, data };
});

route('goalsUpdate', ['PUT'], 'goals/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(GoalPatch);
  const data = await ctx.db(async (db) => {
    const { sql, values } = buildUpdate(input, { title: 'title', description: 'description', category: 'category', targetDate: 'target_date', status: 'status' }, 2);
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
    return one(db, row.goal_id);
  });
  return { data };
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
