/**
 * Daily Auto Diary.
 *
 * The timeline is DERIVED at read time from the source tables (events, tasks, logs, photos…), so
 * it can never drift from — or invent — what the user recorded. Deleting a record removes it from
 * the diary automatically. `daily_timeline` holds only user corrections (hide / relabel) keyed by
 * (date, source_type, source_id). Manual diary entries live in `diary_entries` and are never
 * touched by summary regeneration. Summaries record a hash of the facts they were built from, so
 * the UI can tell when a summary is stale.
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  DiaryEntryInput,
  DiaryEntryPatch,
  IsoDate,
  TimelineCorrectionInput,
  addDays,
  dayRangeUtc,
  eachDate,
  expandOccurrences,
  RHYTHM_DAYS,
  formatMoney,
  habitRhythm,
  isScheduledOn,
  localDate,
  localTime,
  rangeUtc,
  weekStart,
  type DailySummary,
  type DayStats,
  type DiaryDay,
  type DiaryEntry,
  type Photo,
  type TimelineItem,
  type TimelineSource,
} from '@lp/shared';
import { route, uuidParam } from '../core/http';
import { buildUpdate, camel, camelAll, type Db } from '../core/db';
import { badRequest, notFound } from '../core/errors';
import { chatText } from '../core/ai';
import { eventOccurrences } from './calendar';
import { photosOnDate, toPhotos } from './photos';
import { getPreferences } from './me';
import { storageConfigured } from '../core/config';
import { habitsWithProgress } from './habits';
import { loadGoals } from './goals';

const MOOD = ['', 'Rough', 'Low', 'Okay', 'Good', 'Great'];

interface RawItem {
  sourceType: TimelineSource;
  sourceId: string;
  at: Date | null;
  label: string;
  detail: string | null;
  origin: 'auto' | 'manual';
  thumbUrl?: string;
}

/** Build the raw (uncorrected) timeline for a local date from source records. */
async function rawTimeline(db: Db, date: string, tz: string, photos: Photo[]): Promise<RawItem[]> {
  const { start, end } = dayRangeUtc(date, tz);
  const items: RawItem[] = [];
  const sameDay = (d: Date | null) => (d && localDate(d, tz) === date ? d : null);

  for (const e of await eventOccurrences(db, tz, start, end, { withPhotos: false })) {
    items.push({
      sourceType: 'event',
      sourceId: e.id,
      at: e.allDay ? null : new Date(e.occurrenceStart),
      label: e.kind === 'birthday' ? `🎂 ${e.title}` : e.kind === 'anniversary' ? `💝 ${e.title}` : e.title,
      detail: [e.allDay ? 'All day' : `${localTime(new Date(e.occurrenceStart), tz)}–${localTime(new Date(e.occurrenceEnd), tz)}`, e.location].filter(Boolean).join(' · '),
      origin: 'auto',
    });
  }

  const q = (sql: string, extra: unknown[] = []) => db.query<Record<string, any>>(sql, [start, end, ...extra]);

  for (const t of await q('SELECT id, title, original_title, is_shrunk, completed_at, category FROM tasks WHERE completed_at >= $1 AND completed_at < $2')) {
    items.push({ sourceType: 'task', sourceId: t.id, at: t.completed_at, label: t.is_shrunk ? `Started tiny on “${t.original_title}”` : `Completed “${t.title}”`, detail: t.category, origin: 'auto' });
  }
  // Coming back to a habit the day after a single missed one is worth a line; ordinary ticks are not.
  const done = await db.query<{ id: string; name: string; frequency: 'daily' | 'weekly' | 'custom'; days_of_week: number[] | null; created_at: Date; logged_at: Date; dates: string[] }>(
    `SELECT h.id, coalesce(h.original_name, h.name) AS name, h.frequency, h.days_of_week, h.created_at, l.created_at AS logged_at,
       ARRAY(SELECT p.log_date::text FROM habit_logs p WHERE p.habit_id = h.id AND p.log_date >= $2 AND p.log_date < $1) AS dates
     FROM habit_logs l JOIN habits h ON h.id = l.habit_id WHERE l.log_date = $1`,
    [date, addDays(date, -RHYTHM_DAYS)],
  );
  for (const h of done) {
    if (habitRhythm({ frequency: h.frequency, daysOfWeek: h.days_of_week }, h.dates, date, localDate(h.created_at, tz)).state !== 'missed_yesterday_only') continue;
    items.push({ sourceType: 'habit', sourceId: h.id, at: sameDay(h.logged_at), label: `Bounced back on ${h.name} after a rest day—rhythm intact.`, detail: null, origin: 'auto' });
  }
  // Quiet diary: only memorable items get a line. Water, sleep, medicines, other habits, mood, reminders
  // and spending are summarised from `dayStats` in one line instead of one entry per log.
  for (const p of photos) {
    items.push({ sourceType: 'photo', sourceId: p.id, at: sameDay(new Date(p.createdAt)), label: p.caption ? `Photo: ${p.caption}` : 'Added a photo', detail: p.category, origin: 'auto', thumbUrl: p.thumbUrl });
  }
  for (const g of await q('SELECT id, title, achieved_at FROM goals WHERE achieved_at >= $1 AND achieved_at < $2')) {
    items.push({ sourceType: 'goal', sourceId: g.id, at: g.achieved_at, label: `🏆 Achieved goal: ${g.title}`, detail: null, origin: 'auto' });
  }
  for (const g of await q('SELECT id, title, done_at FROM goal_milestones WHERE done_at >= $1 AND done_at < $2')) {
    items.push({ sourceType: 'milestone', sourceId: g.id, at: g.done_at, label: `Milestone reached: ${g.title}`, detail: null, origin: 'auto' });
  }
  for (const d of await db.query<Record<string, any>>('SELECT id, kind, content, occurred_at, created_at FROM diary_entries WHERE entry_date = $1', [date])) {
    const prefix = d.kind === 'gratitude' ? 'Grateful for' : d.kind === 'voice_note' ? 'Voice note' : 'Journal';
    items.push({
      sourceType: 'diary',
      sourceId: d.id,
      at: d.occurred_at ?? sameDay(d.created_at),
      label: `${prefix}: ${d.content.length > 140 ? `${d.content.slice(0, 140)}…` : d.content}`,
      detail: null,
      origin: 'manual',
    });
  }
  return items;
}

async function applyCorrections(db: Db, date: string, raw: RawItem[]): Promise<TimelineItem[]> {
  const corr = await db.query<{ source_type: string; source_id: string; hidden: boolean; label_override: string | null }>(
    'SELECT source_type, source_id, hidden, label_override FROM daily_timeline WHERE entry_date = $1',
    [date],
  );
  const map = new Map(corr.map((c) => [`${c.source_type}:${c.source_id}`, c]));
  return raw
    .map((r) => {
      const key = `${r.sourceType}:${r.sourceId}`;
      const c = map.get(key);
      return {
        key,
        sourceType: r.sourceType,
        sourceId: r.sourceId,
        at: r.at ? r.at.toISOString() : null,
        label: c?.label_override ?? r.label,
        detail: r.detail,
        origin: r.origin,
        hidden: c?.hidden ?? false,
        edited: Boolean(c?.label_override),
        ...(r.thumbUrl ? { thumbUrl: r.thumbUrl } : {}),
      };
    })
    .sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
}

export async function dayStats(db: Db, userId: string, date: string, tz: string): Promise<DayStats> {
  const { start, end } = dayRangeUtc(date, tz);
  const prefs = await getPreferences(db, userId);
  const r = (await db.one<Record<string, number | null>>(
    `SELECT
      (SELECT coalesce(sum(amount_ml), 0) FROM water_logs WHERE logged_at >= $1 AND logged_at < $2)::int AS water,
      (SELECT round(extract(epoch FROM (wake_time - bedtime)) / 60) FROM sleep_logs WHERE wake_time >= $1 AND wake_time < $2 ORDER BY wake_time DESC LIMIT 1)::int AS sleep,
      (SELECT quality FROM sleep_logs WHERE wake_time >= $1 AND wake_time < $2 ORDER BY wake_time DESC LIMIT 1)::int AS sleep_quality,
      (SELECT count(*) FROM tasks WHERE completed_at >= $1 AND completed_at < $2)::int AS tasks_done,
      (SELECT count(*) FROM tasks WHERE status = 'pending' AND coalesce(scheduled_start, due_at) < $2)::int AS tasks_pending,
      (SELECT count(*) FROM habit_logs WHERE log_date = $3)::int AS habits_done,
      (SELECT count(*) FROM medicine_logs WHERE logged_at >= $1 AND logged_at < $2 AND status = 'taken')::int AS med_taken,
      (SELECT count(*) FROM medicine_logs WHERE logged_at >= $1 AND logged_at < $2 AND status = 'skipped')::int AS med_skipped,
      (SELECT count(*) FROM photos WHERE taken_on = $3)::int AS photos,
      (SELECT round(avg(mood)) FROM mood_entries WHERE logged_at >= $1 AND logged_at < $2)::int AS mood,
      (SELECT sleep FROM daily_checkins WHERE checkin_date = $3)::int AS sleep_rating,
      (SELECT sleep_minutes FROM daily_checkins WHERE checkin_date = $3)::int AS sleep_hours_minutes,
      (SELECT coalesce(sum(minutes), 0) FROM activity_logs WHERE log_date = $3 AND kind = 'meditation')::int AS meditation,
      (SELECT coalesce(sum(minutes), 0) FROM activity_logs WHERE log_date = $3 AND kind IN ('walk', 'exercise'))::int AS active,
      (SELECT count(*) FROM meal_logs WHERE log_date = $3)::int AS meals,
      (SELECT coalesce(sum(amount), 0) FROM expenses WHERE spent_date = $3) AS spent`,
    [start, end, date],
  ))!;
  const habits = await db.query<{ frequency: 'daily' | 'weekly' | 'custom'; days_of_week: number[] | null; created_at: Date }>(
    'SELECT frequency, days_of_week, created_at FROM habits WHERE NOT archived',
  );
  const scheduled = habits.filter((h) => localDate(h.created_at, tz) <= date && h.frequency !== 'weekly' && isScheduledOn({ frequency: h.frequency, daysOfWeek: h.days_of_week }, date)).length;
  return {
    waterMl: r.water ?? 0,
    waterGoalMl: prefs.waterGoalMl,
    // Exact bed/wake times win; otherwise the hours set with the moon on the Track page.
    sleepMinutes: r.sleep ?? r.sleep_hours_minutes ?? null,
    meditationMinutes: r.meditation ?? 0,
    activeMinutes: r.active ?? 0,
    meals: r.meals ?? 0,
    sleepQuality: r.sleep_quality ?? null,
    tasksCompleted: r.tasks_done ?? 0,
    tasksPending: r.tasks_pending ?? 0,
    habitsDone: r.habits_done ?? 0,
    habitsScheduled: scheduled,
    medicinesTaken: r.med_taken ?? 0,
    medicinesSkipped: r.med_skipped ?? 0,
    photos: r.photos ?? 0,
    mood: r.mood ?? null,
    sleepRating: r.sleep_rating ?? null,
    spent: Math.round(Number(r.spent ?? 0) * 100) / 100,
    currency: prefs.currency,
  };
}

const hashFacts = (facts: unknown) => createHash('sha256').update(JSON.stringify(facts)).digest('hex').slice(0, 32);

function summaryFacts(date: string, tz: string, timeline: TimelineItem[], entries: DiaryEntry[], stats: DayStats) {
  return {
    date,
    timeline: timeline.filter((t) => !t.hidden).map((t) => ({ time: t.at ? localTime(new Date(t.at), tz) : null, what: t.label, detail: t.detail, type: t.sourceType })),
    journal: entries.map((e) => ({ kind: e.kind, text: e.content })),
    stats,
  };
}

export async function loadDay(db: Db, userId: string, date: string, tz: string): Promise<DiaryDay> {
  const photos = storageConfigured() ? await photosOnDate(db, date) : [];
  const timeline = await applyCorrections(db, date, await rawTimeline(db, date, tz, photos));
  const entries = camelAll<DiaryEntry>(await db.query('SELECT * FROM diary_entries WHERE entry_date = $1 ORDER BY coalesce(occurred_at, created_at)', [date]));
  const stats = await dayStats(db, userId, date, tz);
  const row = await db.one<Record<string, any>>("SELECT * FROM daily_summaries WHERE period = 'day' AND period_start = $1", [date]);
  const hash = hashFacts(summaryFacts(date, tz, timeline, entries, stats));
  const summary: DailySummary | null = row
    ? { id: row.id, date, period: 'day', content: row.content, generator: row.generator, stale: row.source_hash !== hash, generatedAt: row.generated_at.toISOString() }
    : null;
  return { date, timeline, entries, summary, stats, photos };
}

function templateSummary(day: DiaryDay, tz: string): string {
  const s = day.stats;
  const visible = day.timeline.filter((t) => !t.hidden);
  if (!visible.length && !day.entries.length) return 'Nothing was recorded for this day yet. Add a journal note or a photo, and your diary will fill in.';
  const parts: string[] = [];
  const events = visible.filter((t) => t.sourceType === 'event');
  const TINY = /^Started tiny on /;
  const tasks = visible.filter((t) => t.sourceType === 'task' && !TINY.test(t.label));
  const tiny = visible.filter((t) => t.sourceType === 'task' && TINY.test(t.label));
  const bounced = visible.filter((t) => t.sourceType === 'habit');
  if (s.sleepRating) parts.push(`You slept ${['', 'roughly', 'okay', 'well'][s.sleepRating]}.`);
  else if (s.sleepMinutes) parts.push(`You slept ${Math.floor(s.sleepMinutes / 60)}h ${s.sleepMinutes % 60}m.`);
  if (events.length) parts.push(`On your calendar: ${events.map((e) => (e.at ? `${e.label} at ${localTime(new Date(e.at), tz)}` : e.label)).join('; ')}.`);
  if (tasks.length) parts.push(`You completed ${tasks.length} task${tasks.length > 1 ? 's' : ''}: ${tasks.map((t) => t.label.replace(/^Completed /, '')).join(', ')}.`);
  if (tiny.length) parts.push(`You made a tiny start on ${tiny.map((t) => t.label.replace(TINY, '')).join(', ')}.`);
  if (s.tasksPending) parts.push(`${s.tasksPending} task${s.tasksPending > 1 ? 's are' : ' is'} still pending.`);
  if (s.waterMl) parts.push(`You drank ${s.waterMl} ml of water.`);
  if (s.spent) parts.push(`You spent ${formatMoney(s.spent, s.currency)}.`);
  if (s.habitsDone) parts.push(`You kept ${s.habitsDone} habit${s.habitsDone > 1 ? 's' : ''}${s.habitsScheduled ? ` of ${s.habitsScheduled} scheduled` : ''}.`);
  if (bounced.length) parts.push(bounced.map((t) => t.label).join(' '));
  if (s.medicinesTaken || s.medicinesSkipped) parts.push(`Medicines: ${s.medicinesTaken} taken${s.medicinesSkipped ? `, ${s.medicinesSkipped} skipped` : ''}.`);
  if (s.photos) parts.push(`You saved ${s.photos} photo${s.photos > 1 ? 's' : ''} to your memories.`);
  const grat = day.entries.filter((e) => e.kind === 'gratitude');
  if (grat.length) parts.push(`You were grateful for: ${grat.map((g) => g.content).join('; ')}.`);
  if (s.mood) parts.push(`Overall mood: ${MOOD[s.mood]?.toLowerCase()}.`);
  return parts.join(' ');
}

const SUMMARY_SYSTEM = `You write a warm, friendly personal diary summary for the user, in the second person ("you").
STRICT RULES:
- Use ONLY the facts provided in the JSON. Never invent activities, people, places, feelings, times or numbers.
- If something is not in the facts, do not mention it. Do not assume pending tasks were done.
- "Started tiny on X" means they did a 2-minute start on X, not that X is finished. Never mention missed days as failures.
- Journal entries are the user's own words; you may reflect on them gently but must not change their meaning.
- 120–220 words, plain text, short paragraphs, no headings, at most two emoji.
- Cover, when present: what happened, important activities, achievements, pending tasks, health & habits, memories/photos, reflections.`;

export async function generateDaySummary(db: Db, userId: string, date: string, tz: string): Promise<DailySummary> {
  const day = await loadDay(db, userId, date, tz);
  const facts = summaryFacts(date, tz, day.timeline, day.entries, day.stats);
  const hash = hashFacts(facts);
  const hasData = facts.timeline.length > 0 || facts.journal.length > 0;
  const ai = hasData ? await chatText(SUMMARY_SYSTEM, JSON.stringify(facts), { userId, feature: 'diary_summary' }) : null;
  const content = ai ?? templateSummary(day, tz);
  const row = await db.one<Record<string, any>>(
    `INSERT INTO daily_summaries (user_id, period, period_start, content, generator, source_hash)
     VALUES ($1, 'day', $2, $3, $4, $5)
     ON CONFLICT (user_id, period, period_start) DO UPDATE SET content = EXCLUDED.content, generator = EXCLUDED.generator,
       source_hash = EXCLUDED.source_hash, generated_at = now()
     RETURNING *`,
    [userId, date, content, ai ? 'ai' : 'template', hash],
  );
  return { id: row!.id, date, period: 'day', content, generator: ai ? 'ai' : 'template', stale: false, generatedAt: row!.generated_at.toISOString() };
}

export async function addDiaryEntry(db: Db, userId: string, input: z.infer<typeof DiaryEntryInput>): Promise<DiaryEntry> {
  return camel<DiaryEntry>(
    (await db.one('INSERT INTO diary_entries (user_id, entry_date, kind, content, occurred_at) VALUES ($1,$2,$3,$4,$5) RETURNING *', [
      userId,
      input.entryDate,
      input.kind,
      input.content,
      input.occurredAt ?? null,
    ]))!,
  );
}

// ---------- routes ----------
route('diaryDay', ['GET'], 'diary/day/{date}', async (ctx) => {
  const date = IsoDate.parse(ctx.params.date);
  return { data: await ctx.db((db) => loadDay(db, ctx.user.id, date, ctx.user.timezone)) };
});

route(
  'diaryGenerate',
  ['POST'],
  'diary/day/{date}/generate-summary',
  async (ctx) => {
    const date = IsoDate.parse(ctx.params.date);
    return { data: await ctx.db((db) => generateDaySummary(db, ctx.user.id, date, ctx.user.timezone)) };
  },
  { rateLimit: { limit: 20, windowSec: 300 } },
);

route('diarySummaryDelete', ['DELETE'], 'diary/summaries/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM daily_summaries WHERE id = $1 RETURNING id', [id])).length) throw notFound('Summary');
  });
});

route('diaryEntryCreate', ['POST'], 'diary/entries', async (ctx) => {
  const input = await ctx.body(DiaryEntryInput);
  return { status: 201, data: await ctx.db((db) => addDiaryEntry(db, ctx.user.id, input)) };
});

route('diaryEntryUpdate', ['PUT'], 'diary/entries/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(DiaryEntryPatch);
  const data = await ctx.db(async (db) => {
    const { sql, values } = buildUpdate(input, { entryDate: 'entry_date', kind: 'kind', content: 'content', occurredAt: 'occurred_at' }, 2);
    const row = sql ? await db.one(`UPDATE diary_entries SET ${sql} WHERE id = $1 RETURNING *`, [id, ...values]) : await db.one('SELECT * FROM diary_entries WHERE id = $1', [id]);
    if (!row) throw notFound('Diary entry');
    return camel<DiaryEntry>(row);
  });
  return { data };
});

route('diaryEntryDelete', ['DELETE'], 'diary/entries/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM diary_entries WHERE id = $1 RETURNING id', [id])).length) throw notFound('Diary entry');
  });
});

/** Hide / relabel / restore an automatic timeline item for a given day. */
route('diaryCorrect', ['POST'], 'diary/timeline/corrections', async (ctx) => {
  const input = await ctx.body(TimelineCorrectionInput);
  await ctx.db(async (db) => {
    if (input.hidden === false && !input.labelOverride) {
      await db.query('DELETE FROM daily_timeline WHERE entry_date = $1 AND source_type = $2 AND source_id = $3', [input.date, input.sourceType, input.sourceId]);
      return;
    }
    await db.query(
      `INSERT INTO daily_timeline (user_id, entry_date, source_type, source_id, hidden, label_override) VALUES ($1,$2,$3,$4,coalesce($5,false),$6)
       ON CONFLICT (user_id, entry_date, source_type, source_id)
       DO UPDATE SET hidden = coalesce($5, daily_timeline.hidden), label_override = CASE WHEN $7 THEN $6 ELSE daily_timeline.label_override END`,
      [ctx.user.id, input.date, input.sourceType, input.sourceId, input.hidden ?? null, input.labelOverride ?? null, input.labelOverride !== undefined],
    );
  });
});

// ---------- historical diary ----------
const PeriodQuery = z.object({ period: z.enum(['week', 'month', 'year']), date: IsoDate });

function periodRange(period: 'week' | 'month' | 'year', date: string) {
  if (period === 'week') {
    const from = weekStart(date);
    return { from, to: addDays(from, 6) };
  }
  if (period === 'month') {
    const from = `${date.slice(0, 7)}-01`;
    const [y, m] = from.split('-').map(Number);
    const to = new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
    return { from, to };
  }
  return { from: `${date.slice(0, 4)}-01-01`, to: `${date.slice(0, 4)}-12-31` };
}

route('diaryPeriod', ['GET'], 'diary/period', async (ctx) => {
  const q = ctx.queryAs(PeriodQuery);
  const { from, to } = periodRange(q.period, q.date);
  const tz = ctx.user.timezone;
  const { start, end } = rangeUtc(from, to, tz);
  const data = await ctx.db(async (db) => {
    // Set-based per-day aggregation (one indexed range scan per source table).
    const perDay = await db.query<Record<string, any>>(
      `WITH days AS (SELECT generate_series($1::date, $2::date, interval '1 day')::date AS d),
       w AS (SELECT (logged_at AT TIME ZONE $3)::date AS d, sum(amount_ml)::int AS v FROM water_logs WHERE logged_at >= $4 AND logged_at < $5 GROUP BY 1),
       s AS (SELECT DISTINCT ON ((wake_time AT TIME ZONE $3)::date) (wake_time AT TIME ZONE $3)::date AS d,
               round(extract(epoch FROM (wake_time - bedtime)) / 60)::int AS v
             FROM sleep_logs WHERE wake_time >= $4 AND wake_time < $5 ORDER BY (wake_time AT TIME ZONE $3)::date, wake_time DESC),
       t AS (SELECT (completed_at AT TIME ZONE $3)::date AS d, count(*)::int AS v FROM tasks WHERE completed_at >= $4 AND completed_at < $5 GROUP BY 1),
       h AS (SELECT log_date AS d, count(*)::int AS v FROM habit_logs WHERE log_date BETWEEN $1 AND $2 GROUP BY 1),
       e AS (SELECT entry_date AS d, count(*)::int AS v FROM diary_entries WHERE entry_date BETWEEN $1 AND $2 GROUP BY 1),
       p AS (SELECT taken_on AS d, count(*)::int AS v FROM photos WHERE taken_on BETWEEN $1 AND $2 GROUP BY 1),
       m AS (SELECT (logged_at AT TIME ZONE $3)::date AS d, round(avg(mood))::int AS v FROM mood_entries WHERE logged_at >= $4 AND logged_at < $5 GROUP BY 1)
       SELECT to_char(days.d, 'YYYY-MM-DD') AS date, coalesce(w.v, 0) AS water_ml, s.v AS sleep_minutes, coalesce(t.v, 0) AS tasks_completed,
              coalesce(h.v, 0) AS habits_done, coalesce(e.v, 0) AS entries, coalesce(p.v, 0) AS photos, m.v AS mood
       FROM days LEFT JOIN w USING (d) LEFT JOIN s USING (d) LEFT JOIN t USING (d) LEFT JOIN h USING (d)
            LEFT JOIN e USING (d) LEFT JOIN p USING (d) LEFT JOIN m USING (d)
       ORDER BY days.d`,
      [from, to, tz, start, end],
    );
    const entries = camelAll<DiaryEntry>(await db.query('SELECT * FROM diary_entries WHERE entry_date BETWEEN $1 AND $2 ORDER BY entry_date DESC, created_at DESC LIMIT 200', [from, to]));
    const summaries = camelAll<Record<string, unknown>>(
      await db.query("SELECT id, period, period_start, content, generator, generated_at FROM daily_summaries WHERE period_start BETWEEN $1 AND $2 ORDER BY period_start DESC", [from, to]),
    );
    const photos = storageConfigured()
      ? await toPhotos(db, await db.query<any>('SELECT * FROM photos WHERE taken_on BETWEEN $1 AND $2 ORDER BY pinned DESC, taken_on DESC LIMIT 24', [from, to]))
      : [];
    return { period: q.period, from, to, days: camelAll(perDay), entries, summaries, photos };
  });
  return { data };
});

route('diarySearch', ['GET'], 'diary/search', async (ctx) => {
  const q = z.string().trim().min(2).max(100).parse(ctx.query.get('q'));
  const like = `%${q}%`;
  const data = await ctx.db(async (db) => {
    const entries = await db.query<Record<string, any>>("SELECT id, to_char(entry_date,'YYYY-MM-DD') AS date, kind, content FROM diary_entries WHERE content ILIKE $1 ORDER BY entry_date DESC LIMIT 50", [like]);
    const summaries = await db.query<Record<string, any>>("SELECT id, to_char(period_start,'YYYY-MM-DD') AS date, period, content FROM daily_summaries WHERE content ILIKE $1 ORDER BY period_start DESC LIMIT 30", [like]);
    const events = await db.query<Record<string, any>>('SELECT id, title, start_at FROM calendar_events WHERE title ILIKE $1 OR description ILIKE $1 ORDER BY start_at DESC LIMIT 30', [like]);
    const photos = await db.query<Record<string, any>>("SELECT id, caption, to_char(taken_on,'YYYY-MM-DD') AS date FROM photos WHERE caption ILIKE $1 ORDER BY taken_on DESC LIMIT 30", [like]);
    const snippet = (text: string) => {
      const i = text.toLowerCase().indexOf(q.toLowerCase());
      return (i > 40 ? '…' : '') + text.slice(Math.max(0, i - 40), i + 120) + (text.length > i + 120 ? '…' : '');
    };
    return [
      ...entries.map((e) => ({ type: 'entry', id: e.id, date: e.date, title: e.kind === 'gratitude' ? 'Gratitude' : 'Journal', snippet: snippet(e.content) })),
      ...summaries.map((s) => ({ type: 'summary', id: s.id, date: s.date, title: `${s.period === 'day' ? 'Daily' : s.period} summary`, snippet: snippet(s.content) })),
      ...events.map((e) => ({ type: 'event', id: e.id, date: localDate(e.start_at, ctx.user.timezone), title: e.title, snippet: '' })),
      ...photos.map((p) => ({ type: 'photo', id: p.id, date: p.date, title: 'Photo', snippet: p.caption ?? '' })),
    ].sort((a, b) => b.date.localeCompare(a.date));
  });
  return { data };
});

route('diaryOnThisDay', ['GET'], 'diary/on-this-day', async (ctx) => {
  const date = IsoDate.parse(ctx.query.get('date'));
  const md = date.slice(5);
  const data = await ctx.db(async (db) => {
    const entries = camelAll<DiaryEntry>(await db.query("SELECT * FROM diary_entries WHERE to_char(entry_date,'MM-DD') = $1 AND entry_date < $2 ORDER BY entry_date DESC LIMIT 20", [md, date]));
    const summaries = camelAll(await db.query("SELECT id, period_start, content FROM daily_summaries WHERE period = 'day' AND to_char(period_start,'MM-DD') = $1 AND period_start < $2 ORDER BY period_start DESC LIMIT 10", [md, date]));
    const photos = storageConfigured()
      ? await toPhotos(db, await db.query<any>("SELECT * FROM photos WHERE to_char(taken_on,'MM-DD') = $1 AND taken_on < $2 ORDER BY taken_on DESC LIMIT 20", [md, date]))
      : [];
    return { date, entries, summaries, photos };
  });
  return { data };
});

/** My Life – Year in Review. Every figure is computed from stored records. */
route('diaryYear', ['GET'], 'diary/year/{year}', async (ctx) => {
  const year = z.coerce.number().int().min(2000).max(2100).parse(ctx.params.year);
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const tz = ctx.user.timezone;
  const { start, end } = rangeUtc(from, to, tz);
  const today = localDate(new Date(), tz);
  const data = await ctx.db(async (db) => {
    const photos = storageConfigured()
      ? await toPhotos(db, await db.query<any>('SELECT * FROM photos WHERE taken_on BETWEEN $1 AND $2 ORDER BY pinned DESC, taken_on DESC LIMIT 24', [from, to]))
      : [];
    const goals = (await loadGoals(db)).filter((g) => g.achievedAt && localDate(new Date(g.achievedAt), tz).startsWith(String(year)));
    const milestones = camelAll(await db.query("SELECT m.title, m.done_at, g.title AS goal_title FROM goal_milestones m JOIN goals g ON g.id = m.goal_id WHERE m.done_at >= $1 AND m.done_at < $2 ORDER BY m.done_at", [start, end]));
    const habitTo = to < today ? to : today;
    const habits = (await habitsWithProgress(db, habitTo, from, habitTo)).map((h) => ({ name: h.name, color: h.color, daysDone: h.doneDates.length }));
    const memorable = camelAll<DiaryEntry>(
      await db.query("SELECT * FROM diary_entries WHERE entry_date BETWEEN $1 AND $2 AND kind IN ('journal','gratitude') ORDER BY length(content) DESC LIMIT 8", [from, to]),
    );
    const specialRows = await db.query<any>("SELECT * FROM calendar_events WHERE kind IN ('birthday','anniversary') AND start_at < $1", [end]);
    const occasions = specialRows
      .flatMap((r) => expandOccurrences({ start: r.start_at, end: r.end_at, rrule: r.rrule, timeZone: tz, rangeStart: start, rangeEnd: end }).map((o) => ({ title: r.title, kind: r.kind, date: localDate(o.start, tz) })))
      .sort((a, b) => a.date.localeCompare(b.date));
    const totals = (await db.one<Record<string, number>>(
      `SELECT
        (SELECT count(*) FROM tasks WHERE completed_at >= $1 AND completed_at < $2)::int AS tasks_completed,
        (SELECT coalesce(sum(amount_ml),0) FROM water_logs WHERE logged_at >= $1 AND logged_at < $2)::bigint AS water_ml,
        (SELECT round(avg(extract(epoch FROM (wake_time - bedtime))/60)) FROM sleep_logs WHERE wake_time >= $1 AND wake_time < $2)::int AS avg_sleep_minutes,
        (SELECT count(*) FROM habit_logs WHERE log_date BETWEEN $3 AND $4)::int AS habit_checkins,
        (SELECT count(*) FROM diary_entries WHERE entry_date BETWEEN $3 AND $4)::int AS diary_entries,
        (SELECT count(*) FROM photos WHERE taken_on BETWEEN $3 AND $4)::int AS photos,
        (SELECT count(*) FROM calendar_events WHERE start_at >= $1 AND start_at < $2)::int AS events`,
      [start, end, from, to],
    ))!;
    const monthly = await db.query<Record<string, any>>(
      `SELECT m AS month,
        (SELECT count(*) FROM tasks WHERE completed_at >= $1 AND completed_at < $2 AND extract(month FROM completed_at AT TIME ZONE $3) = m)::int AS tasks,
        (SELECT count(*) FROM photos WHERE taken_on BETWEEN $4 AND $5 AND extract(month FROM taken_on) = m)::int AS photos,
        (SELECT count(*) FROM diary_entries WHERE entry_date BETWEEN $4 AND $5 AND extract(month FROM entry_date) = m)::int AS entries,
        (SELECT count(*) FROM habit_logs WHERE log_date BETWEEN $4 AND $5 AND extract(month FROM log_date) = m)::int AS habits,
        (SELECT title FROM goal_milestones WHERE done_at >= $1 AND done_at < $2 AND extract(month FROM done_at AT TIME ZONE $3) = m ORDER BY done_at LIMIT 1) AS highlight
       FROM generate_series(1, 12) AS m`,
      [start, end, tz, from, to],
    );
    return { year, photos, goals, milestones, habits, memorable, occasions, totals: camel(totals), monthly: camelAll(monthly) };
  });
  return { data };
});

/** Background summary entry point (nightly job / queue). */
export async function generateForUser(db: Db, userId: string, date: string, tz: string) {
  const day = await loadDay(db, userId, date, tz);
  if (!day.timeline.length && !day.entries.length) return null; // nothing recorded — don't write an empty summary
  if (day.summary && !day.summary.stale) return day.summary;
  return generateDaySummary(db, userId, date, tz);
}

export { periodRange };
