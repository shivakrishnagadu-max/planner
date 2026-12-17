import { z } from 'zod';
import { ReminderInput, ReminderPatch, SnoozeInput, nextOccurrence, type Reminder } from '@lp/shared';
import { route, uuidParam } from '../core/http';
import { buildUpdate, camel, camelAll, type Db } from '../core/db';
import { badRequest, notFound } from '../core/errors';

export function computeNextFire(startAt: Date, rrule: string | null | undefined, timeZone: string, after = new Date()) {
  return nextOccurrence({ start: startAt, rrule, timeZone, after: new Date(after.getTime() - 1000) });
}

export async function createReminder(
  db: Db,
  userId: string,
  timeZone: string,
  input: ReminderInput,
  medicineId: string | null = null,
): Promise<Reminder> {
  const start = new Date(input.startAt);
  const next = computeNextFire(start, input.rrule, timeZone);
  if (!next && !input.rrule) throw badRequest('That time has already passed — pick a future time');
  if (!next) throw badRequest('This repeat rule has no future occurrences');
  const row = await db.one(
    `INSERT INTO reminders (user_id, title, notes, start_at, rrule, priority, channels, next_fire_at, medicine_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [userId, input.title, input.notes ?? null, start, input.rrule ?? null, input.priority, input.channels, next, medicineId],
  );
  return camel<Reminder>(row!);
}

/** Active reminder with the same title firing at the same time — prevents silent duplicates. */
export async function findDuplicateReminder(db: Db, title: string, nextFireAt: Date | null) {
  return db.one<{ id: string; title: string }>(
    `SELECT id, title FROM reminders WHERE status = 'active' AND lower(title) = lower($1)
     AND (next_fire_at = $2 OR ($2 IS NULL AND next_fire_at IS NULL)) LIMIT 1`,
    [title, nextFireAt],
  );
}

export async function upcomingReminders(db: Db, limit = 10): Promise<Reminder[]> {
  return camelAll<Reminder>(
    await db.query(
      `SELECT * FROM reminders WHERE status = 'active' AND coalesce(snoozed_until, next_fire_at) IS NOT NULL
       ORDER BY coalesce(snoozed_until, next_fire_at) LIMIT $1`,
      [limit],
    ),
  );
}

const ListQuery = z.object({
  status: z.enum(['active', 'completed', 'paused', 'all']).default('all'),
  includeMedicine: z.enum(['true', 'false']).default('true'),
});

route('remindersList', ['GET'], 'reminders', async (ctx) => {
  const q = ctx.queryAs(ListQuery);
  const where: string[] = [];
  const params: unknown[] = [];
  if (q.status !== 'all') {
    params.push(q.status);
    where.push(`status = $${params.length}`);
  }
  if (q.includeMedicine === 'false') where.push('medicine_id IS NULL');
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const data = await ctx.db(async (db) =>
    camelAll<Reminder>(
      await db.query(
        `SELECT * FROM reminders ${w}
         ORDER BY (status <> 'active'), coalesce(snoozed_until, next_fire_at) NULLS LAST, created_at DESC LIMIT 500`,
        params,
      ),
    ),
  );
  return { data };
});

route('remindersCreate', ['POST'], 'reminders', async (ctx) => {
  const input = await ctx.body(ReminderInput);
  const data = await ctx.db((db) => createReminder(db, ctx.user.id, ctx.user.timezone, input));
  return { status: 201, data };
});

route('remindersUpdate', ['PUT'], 'reminders/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(ReminderPatch);
  const data = await ctx.db(async (db) => {
    const cur = await db.one<{ start_at: Date; rrule: string | null; status: string }>('SELECT start_at, rrule, status FROM reminders WHERE id = $1', [id]);
    if (!cur) throw notFound('Reminder');
    const { sql, values } = buildUpdate(
      input,
      { title: 'title', notes: 'notes', startAt: 'start_at', rrule: 'rrule', priority: 'priority', channels: 'channels', status: 'status' },
      2,
    );
    if (sql) await db.query(`UPDATE reminders SET ${sql} WHERE id = $1`, [id, ...values]);
    // Re-plan the schedule whenever timing or status changes.
    if (input.startAt !== undefined || input.rrule !== undefined || input.status === 'active') {
      const start = input.startAt ? new Date(input.startAt) : cur.start_at;
      const rrule = input.rrule !== undefined ? input.rrule : cur.rrule;
      await db.query('UPDATE reminders SET next_fire_at = $2, snoozed_until = NULL WHERE id = $1', [id, computeNextFire(start, rrule, ctx.user.timezone)]);
    }
    return camel<Reminder>((await db.one('SELECT * FROM reminders WHERE id = $1', [id]))!);
  });
  return { data };
});

route('remindersDelete', ['DELETE'], 'reminders/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    const r = await db.query('DELETE FROM reminders WHERE id = $1 RETURNING id', [id]);
    if (!r.length) throw notFound('Reminder');
  });
});

route('remindersSnooze', ['POST'], 'reminders/{id}/snooze', async (ctx) => {
  const id = uuidParam(ctx);
  const { minutes } = await ctx.body(SnoozeInput);
  const data = await ctx.db(async (db) => {
    const row = await db.one(
      `UPDATE reminders SET snoozed_until = now() + make_interval(mins => $2), status = 'active' WHERE id = $1 RETURNING *`,
      [id, minutes],
    );
    if (!row) throw notFound('Reminder');
    return camel<Reminder>(row);
  });
  return { data };
});

/**
 * Complete: one-time reminders are finished; recurring reminders skip the current/next
 * occurrence and stay active for the following one.
 */
route('remindersComplete', ['POST'], 'reminders/{id}/complete', async (ctx) => {
  const id = uuidParam(ctx);
  const data = await ctx.db(async (db) => {
    const cur = await db.one<{ start_at: Date; rrule: string | null; next_fire_at: Date | null; last_fired_at: Date | null }>(
      'SELECT start_at, rrule, next_fire_at, last_fired_at FROM reminders WHERE id = $1',
      [id],
    );
    if (!cur) throw notFound('Reminder');
    if (!cur.rrule) {
      await db.query("UPDATE reminders SET status = 'completed', snoozed_until = NULL, next_fire_at = NULL WHERE id = $1", [id]);
    } else {
      // If the latest occurrence already fired, the next one is already scheduled; otherwise skip ahead.
      const firedRecently = cur.last_fired_at && cur.next_fire_at && cur.last_fired_at > new Date(Date.now() - 12 * 3600_000);
      const next = firedRecently ? cur.next_fire_at : cur.next_fire_at ? computeNextFire(cur.start_at, cur.rrule, ctx.user.timezone, new Date(cur.next_fire_at.getTime() + 1000)) : null;
      await db.query('UPDATE reminders SET snoozed_until = NULL, next_fire_at = $2 WHERE id = $1', [id, next]);
    }
    await db.query('UPDATE notifications SET read_at = coalesce(read_at, now()) WHERE reminder_id = $1', [id]);
    return camel<Reminder>((await db.one('SELECT * FROM reminders WHERE id = $1', [id]))!);
  });
  return { data };
});
