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
import { isScheduledOn } from '@lp/shared';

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
    };
  });
  return { data };
});
