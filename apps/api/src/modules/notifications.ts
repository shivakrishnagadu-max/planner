import { z } from 'zod';
import { IsoDateTime, type AppNotification } from '@lp/shared';
import { route, uuidParam } from '../core/http';
import { camelAll, type Db } from '../core/db';
import { notFound } from '../core/errors';
import { computeNextFire } from '../modules/reminders';

const ListQuery = z.object({ unread: z.enum(['true', 'false']).default('false'), since: IsoDateTime.optional() });

route('notificationsList', ['GET'], 'notifications', async (ctx) => {
  const q = ctx.queryAs(ListQuery);
  const where: string[] = [];
  const params: unknown[] = [];
  if (q.unread === 'true') where.push('n.read_at IS NULL');
  if (q.since) {
    params.push(q.since);
    where.push(`n.created_at > $${params.length}`);
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const data = await ctx.db(async (db) =>
    camelAll<AppNotification & { channels: string[] | null }>(
      await db.query(
        `SELECT n.id, n.title, n.body, n.kind, n.reminder_id, n.link, n.scheduled_for, n.read_at, n.created_at, r.channels
         FROM notifications n LEFT JOIN reminders r ON r.id = n.reminder_id ${w}
         ORDER BY n.created_at DESC LIMIT 100`,
        params,
      ),
    ),
  );
  return { data };
});

route('notificationsRead', ['POST'], 'notifications/{id}/read', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('UPDATE notifications SET read_at = coalesce(read_at, now()) WHERE id = $1 RETURNING id', [id])).length) throw notFound('Notification');
  });
});

route('notificationsReadAll', ['POST'], 'notifications/read-all', async (ctx) => {
  await ctx.db((db) => db.query('UPDATE notifications SET read_at = now() WHERE read_at IS NULL'));
});

/** Dismiss one notification. The reminder itself (and the diary, which reads fire history) is untouched. */
route('notificationsDelete', ['DELETE'], 'notifications/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM notifications WHERE id = $1 RETURNING id', [id])).length) throw notFound('Notification');
  });
});

/** Clear the inbox. */
route('notificationsClear', ['POST'], 'notifications/clear', async (ctx) => {
  const n = await ctx.db((db) => db.query('DELETE FROM notifications RETURNING id'));
  return { data: { cleared: n.length } };
});

interface DueRow {
  id: string;
  user_id: string;
  title: string;
  notes: string | null;
  start_at: Date;
  rrule: string | null;
  next_fire_at: Date | null;
  snoozed_until: Date | null;
  medicine_id: string | null;
  timezone: string;
}

/**
 * Reminder dispatcher (system context). Idempotent: a unique (reminder_id, scheduled_for) job
 * row guarantees one notification per occurrence even if two timer executions overlap, and
 * FOR UPDATE SKIP LOCKED lets parallel instances share the work. After downtime only the most
 * recent missed occurrence is delivered (no flood of stale alerts).
 */
export async function dispatchDueReminders(db: Db, now = new Date()): Promise<number> {
  const due = await db.query<DueRow>(
    `SELECT r.id, r.user_id, r.title, r.notes, r.start_at, r.rrule, r.next_fire_at, r.snoozed_until, r.medicine_id, u.timezone
     FROM reminders r JOIN users u ON u.id = r.user_id
     WHERE r.status = 'active' AND coalesce(r.snoozed_until, r.next_fire_at) <= $1
     ORDER BY coalesce(r.snoozed_until, r.next_fire_at)
     LIMIT 500
     FOR UPDATE OF r SKIP LOCKED`,
    [now],
  );
  let sent = 0;
  for (const r of due) {
    const fireAt = r.snoozed_until ?? r.next_fire_at!;
    const job = await db.one<{ id: string }>(
      `INSERT INTO notification_jobs (user_id, reminder_id, scheduled_for, status, attempts)
       VALUES ($1, $2, $3, 'delivered', 1) ON CONFLICT (reminder_id, scheduled_for) DO NOTHING RETURNING id`,
      [r.user_id, r.id, fireAt],
    );
    if (job) {
      await db.query(
        `INSERT INTO notifications (user_id, job_id, reminder_id, kind, title, body, scheduled_for) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [r.user_id, job.id, r.id, r.medicine_id ? 'medicine' : 'reminder', r.title, r.notes, fireAt],
      );
      sent++;
    }
    // Schedule the next occurrence after "now" (skipping any missed ones).
    const next =
      r.snoozed_until && r.next_fire_at && r.next_fire_at > now ? r.next_fire_at : computeNextFire(r.start_at, r.rrule, r.timezone, new Date(now.getTime() + 1000));
    await db.query('UPDATE reminders SET snoozed_until = NULL, next_fire_at = $2, last_fired_at = $3 WHERE id = $1', [r.id, next, now]);
  }
  return sent;
}
