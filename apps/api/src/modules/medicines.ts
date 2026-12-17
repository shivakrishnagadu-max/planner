import { z } from 'zod';
import { IsoDate, MedicineInput, MedicineLogInput, MedicinePatch, atLocalTime, dayOfWeek, rangeUtc, type Medicine, type MedicineDose, type MedicineLog } from '@lp/shared';
import { route, uuidParam } from '../core/http';
import { buildUpdate, camel, camelAll, type Db } from '../core/db';
import { badRequest, notFound } from '../core/errors';
import { computeNextFire, createReminder } from './reminders';

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** Keep linked reminders in step with the medicine's schedule (one reminder per daily time). */
async function syncReminders(db: Db, userId: string, tz: string, m: Medicine) {
  await db.query('DELETE FROM reminders WHERE medicine_id = $1', [m.id]);
  if (!m.active || !m.remind || m.frequency === 'as_needed' || !m.times.length) return;
  let rrule = m.frequency === 'weekly' && m.daysOfWeek?.length ? `FREQ=WEEKLY;BYDAY=${m.daysOfWeek.map((d) => BYDAY[d]).join(',')}` : 'FREQ=DAILY';
  if (m.endDate) rrule += `;UNTIL=${m.endDate.replace(/-/g, '')}T235959Z`;
  for (const t of m.times) {
    const startAt = atLocalTime(m.startDate, t, tz);
    if (!computeNextFire(startAt, rrule, tz)) continue;
    await createReminder(
      db,
      userId,
      tz,
      { title: `Take ${m.name}${m.dosage ? ` (${m.dosage})` : ''}`, notes: m.notes ?? null, startAt: startAt.toISOString(), rrule, priority: 'high', channels: ['in_app', 'browser'] },
      m.id,
    );
  }
}

/** Scheduled doses for a local date, joined with what was actually logged. */
export async function dosesForDate(db: Db, date: string, tz: string): Promise<MedicineDose[]> {
  const meds = camelAll<Medicine>(
    await db.query(
      `SELECT * FROM medicines WHERE active AND frequency <> 'as_needed' AND start_date <= $1 AND (end_date IS NULL OR end_date >= $1)`,
      [date],
    ),
  );
  const { start, end } = rangeUtc(date, date, tz);
  const logs = await db.query<{ id: string; medicine_id: string; status: 'taken' | 'skipped'; scheduled_for: Date }>(
    'SELECT id, medicine_id, status, scheduled_for FROM medicine_logs WHERE scheduled_for >= $1 AND scheduled_for < $2',
    [start, end],
  );
  const now = Date.now();
  const doses: MedicineDose[] = [];
  for (const m of meds) {
    if (m.frequency === 'weekly' && m.daysOfWeek?.length && !m.daysOfWeek.includes(dayOfWeek(date))) continue;
    for (const t of m.times) {
      const at = atLocalTime(date, t, tz);
      const log = logs.find((l) => l.medicine_id === m.id && l.scheduled_for.getTime() === at.getTime());
      doses.push({
        medicineId: m.id,
        name: m.name,
        dosage: m.dosage,
        scheduledFor: at.toISOString(),
        status: log ? log.status : at.getTime() <= now ? 'due' : 'upcoming',
        logId: log?.id ?? null,
      });
    }
  }
  return doses.sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
}

const COLS = {
  name: 'name',
  dosage: 'dosage',
  frequency: 'frequency',
  daysOfWeek: 'days_of_week',
  times: 'times',
  startDate: 'start_date',
  endDate: 'end_date',
  remind: 'remind',
  notes: 'notes',
  active: 'active',
};

route('medicinesList', ['GET'], 'medicines', async (ctx) => {
  const data = await ctx.db(async (db) => camelAll<Medicine>(await db.query('SELECT * FROM medicines ORDER BY active DESC, name')));
  return { data };
});

route('medicinesCreate', ['POST'], 'medicines', async (ctx) => {
  const input = await ctx.body(MedicineInput);
  if (input.endDate && input.endDate < input.startDate) throw badRequest('End date must be after start date');
  const data = await ctx.db(async (db) => {
    const m = camel<Medicine>(
      (await db.one(
        `INSERT INTO medicines (user_id, name, dosage, frequency, days_of_week, times, start_date, end_date, remind, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [ctx.user.id, input.name, input.dosage ?? null, input.frequency, input.daysOfWeek ?? null, input.times, input.startDate, input.endDate ?? null, input.remind, input.notes ?? null],
      ))!,
    );
    await syncReminders(db, ctx.user.id, ctx.user.timezone, m);
    return m;
  });
  return { status: 201, data };
});

route('medicinesUpdate', ['PUT'], 'medicines/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(MedicinePatch);
  const data = await ctx.db(async (db) => {
    const { sql, values } = buildUpdate(input, COLS, 2);
    const row = sql ? await db.one(`UPDATE medicines SET ${sql} WHERE id = $1 RETURNING *`, [id, ...values]) : await db.one('SELECT * FROM medicines WHERE id = $1', [id]);
    if (!row) throw notFound('Medicine');
    const m = camel<Medicine>(row);
    if (m.endDate && m.endDate < m.startDate) throw badRequest('End date must be after start date');
    await syncReminders(db, ctx.user.id, ctx.user.timezone, m);
    return m;
  });
  return { data };
});

route('medicinesDelete', ['DELETE'], 'medicines/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM medicines WHERE id = $1 RETURNING id', [id])).length) throw notFound('Medicine');
  });
});

route('medicinesDoses', ['GET'], 'medicines/doses', async (ctx) => {
  const date = IsoDate.parse(ctx.query.get('date'));
  return { data: await ctx.db((db) => dosesForDate(db, date, ctx.user.timezone)) };
});

route('medicinesLog', ['POST'], 'medicines/{id}/logs', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(MedicineLogInput);
  const data = await ctx.db(async (db) => {
    const med = await db.one('SELECT id FROM medicines WHERE id = $1', [id]);
    if (!med) throw notFound('Medicine');
    // One log per scheduled dose: re-logging a dose switches taken ↔ skipped instead of duplicating.
    const row = input.scheduledFor
      ? await db.one(
          `INSERT INTO medicine_logs (user_id, medicine_id, status, scheduled_for, logged_at) VALUES ($1,$2,$3,$4,coalesce($5, now()))
           ON CONFLICT (medicine_id, scheduled_for) WHERE scheduled_for IS NOT NULL
           DO UPDATE SET status = EXCLUDED.status, logged_at = EXCLUDED.logged_at RETURNING *`,
          [ctx.user.id, id, input.status, input.scheduledFor, input.loggedAt ?? null],
        )
      : await db.one('INSERT INTO medicine_logs (user_id, medicine_id, status, logged_at) VALUES ($1,$2,$3,coalesce($4, now())) RETURNING *', [ctx.user.id, id, input.status, input.loggedAt ?? null]);
    return camel(row!);
  });
  return { status: 201, data };
});

route('medicinesLogDelete', ['DELETE'], 'medicines/logs/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM medicine_logs WHERE id = $1 RETURNING id', [id])).length) throw notFound('Medicine log');
  });
});

const HistoryQuery = z.object({ from: IsoDate, to: IsoDate });
route('medicinesHistory', ['GET'], 'medicines/logs', async (ctx) => {
  const q = ctx.queryAs(HistoryQuery);
  const { start, end } = rangeUtc(q.from, q.to, ctx.user.timezone);
  const data = await ctx.db(async (db) =>
    camelAll<MedicineLog>(
      await db.query(
        `SELECT l.id, l.medicine_id, m.name AS medicine_name, l.status, l.scheduled_for, l.logged_at
         FROM medicine_logs l JOIN medicines m ON m.id = l.medicine_id
         WHERE l.logged_at >= $1 AND l.logged_at < $2 ORDER BY l.logged_at DESC LIMIT 1000`,
        [start, end],
      ),
    ),
  );
  return { data };
});
