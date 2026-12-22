import { IsoDate, addDays, dayRangeUtc, localDate, quoteForDate, rangeUtc, type DashboardData, type DiaryEntry, type Task } from '@lp/shared';
import { route } from '../core/http';
import { camelAll } from '../core/db';
import { storageConfigured } from '../core/config';
import { eventOccurrences } from './calendar';
import { upcomingReminders } from './reminders';
import { sleepEndingOn } from './health';
import { dosesForDate } from './medicines';
import { habitsWithProgress } from './habits';
import { toPhotos } from './photos';
import { getPreferences } from './me';
import { isScheduledOn, monthBounds, roundMoney } from '@lp/shared';
import type { Db } from '../core/db';

async function moneySnapshot(db: Db, date: string, currency: string | null): Promise<DashboardData['money']> {
  const { first, last } = monthBounds(date.slice(0, 7));
  const totals = (await db.one<{ today: number; month: number }>(
    'SELECT coalesce(sum(amount) FILTER (WHERE spent_date = $3), 0) AS today, coalesce(sum(amount), 0) AS month FROM expenses WHERE spent_date BETWEEN $1 AND $2',
    [first, last, date],
  ))!;
  const budget = await db.one<{ monthly_limit: number }>('SELECT monthly_limit FROM budgets WHERE tag_id IS NULL');
  const top = await db.one<{ name: string; emoji: string | null; color: string; total: number }>(
    `SELECT t.name, t.emoji, t.color, sum(e.amount) AS total FROM expense_tags t
     JOIN expense_tag_links l ON l.tag_id = t.id JOIN expenses e ON e.id = l.expense_id
     WHERE e.spent_date BETWEEN $1 AND $2 GROUP BY t.id ORDER BY total DESC LIMIT 1`,
    [first, last],
  );
  const bill = await db.one<{ id: string; name: string; amount: number; next_due: string }>(
    "SELECT id, name, amount, to_char(next_due, 'YYYY-MM-DD') AS next_due FROM bills WHERE active ORDER BY next_due LIMIT 1",
  );
  return {
    currency,
    today: roundMoney(totals.today),
    month: roundMoney(totals.month),
    monthBudget: budget?.monthly_limit ?? null,
    topTag: top ? { ...top, total: roundMoney(top.total) } : null,
    nextBill: bill ? { id: bill.id, name: bill.name, amount: bill.amount, nextDue: bill.next_due } : null,
  };
}

/** One round-trip for the whole dashboard. */
route('dashboard', ['GET'], 'dashboard', async (ctx) => {
  const tz = ctx.user.timezone;
  const date = ctx.query.get('date') ? IsoDate.parse(ctx.query.get('date')) : localDate(new Date(), tz);
  const data = await ctx.db(async (db): Promise<DashboardData> => {
    const { start, end } = dayRangeUtc(date, tz);
    const prefs = await getPreferences(db, ctx.user.id);
    const topTasks = camelAll<Task>(
      await db.query(
        `SELECT * FROM tasks WHERE status = 'pending' OR (completed_at >= $1 AND completed_at < $2)
         ORDER BY (status = 'completed'), is_top_priority DESC,
           CASE priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END DESC, due_at NULLS LAST
         LIMIT 3`,
        [start, end],
      ),
    );
    const progress = (await db.one<{ completed: number; total: number; pendingAll: number }>(
      `SELECT count(*) FILTER (WHERE status = 'pending')::int AS "pendingAll",
              count(*) FILTER (WHERE completed_at >= $1 AND completed_at < $2)::int AS completed,
              count(*) FILTER (WHERE (completed_at >= $1 AND completed_at < $2)
                OR (status = 'pending' AND (coalesce(scheduled_start, due_at) < $2)))::int AS total
       FROM tasks`,
      [start, end],
    ))!;
    const water = (await db.one<{ total: number }>('SELECT coalesce(sum(amount_ml),0)::int AS total FROM water_logs WHERE logged_at >= $1 AND logged_at < $2', [start, end]))!;
    const week = rangeUtc(addDays(date, -6), date, tz);
    const avg = await db.one<{ avg: number | null }>(
      'SELECT round(avg(extract(epoch FROM (wake_time - bedtime)) / 60))::int AS avg FROM sleep_logs WHERE wake_time >= $1 AND wake_time < $2',
      [week.start, week.end],
    );
    const habits = (await habitsWithProgress(db, date, date, date)).map((h) => ({
      id: h.id,
      name: h.name,
      color: h.color,
      icon: h.icon,
      doneToday: h.doneDates.includes(date),
      scheduledToday: isScheduledOn(h, date),
      streak: h.streak.current,
    }));
    const pinned = storageConfigured()
      ? await toPhotos(db, await db.query<any>('SELECT * FROM photos WHERE pinned ORDER BY taken_on DESC LIMIT 6'))
      : [];
    return {
      date,
      quote: quoteForDate(date),
      topTasks,
      events: await eventOccurrences(db, tz, start, end),
      reminders: await upcomingReminders(db, 6),
      taskProgress: progress,
      water: { totalMl: water.total, goalMl: prefs.waterGoalMl },
      sleep: await sleepEndingOn(db, date, tz),
      sleepAvg7: avg?.avg ?? null,
      medicines: await dosesForDate(db, date, tz),
      habits,
      pinnedPhotos: pinned,
      recentDiary: camelAll<DiaryEntry>(await db.query('SELECT * FROM diary_entries ORDER BY entry_date DESC, created_at DESC LIMIT 3')),
      money: await moneySnapshot(db, date, prefs.currency),
    };
  });
  return { data };
});
