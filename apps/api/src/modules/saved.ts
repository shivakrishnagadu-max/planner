/**
 * "Saved to try": links and ideas you want to come back to, with your own note, tags and an
 * optional day. One becomes a task when you're ready ("Add to tasks"); finishing that task marks the
 * idea as tried. Plan My Day, Today and the assistant suggest what fits a day (`ideasFor`).
 */
import { z } from 'zod';
import {
  IsoDate,
  LinkPreviewInput,
  SavedItemInput,
  SavedItemPatch,
  SavedTaskInput,
  TaskInput,
  atLocalTime,
  extractUrl,
  ideasForDay,
  localDate,
  shortLink,
  siteOf,
  tryWhen,
  type IdeaSuggestion,
  type SavedItem,
} from '@lp/shared';
import { route, uuidParam } from '../core/http';
import { camel, type Db } from '../core/db';
import { badRequest, notFound } from '../core/errors';
import { linkPreview } from '../core/linkPreview';
import { createTask } from './tasks';
import { getPreferences } from './me';

const SELECT = `SELECT s.id, s.url, s.title, s.note, s.tags, s.site, s.thumbnail_url,
    to_char(s.try_on, 'YYYY-MM-DD') AS try_on, to_char(s.try_at, 'HH24:MI') AS try_at,
    -- A deleted task leaves the idea to try again.
    CASE WHEN s.status = 'planned' AND s.task_id IS NULL THEN 'to_try' ELSE s.status END AS status,
    s.task_id, s.done_at, s.created_at,
    (SELECT json_build_object('id', t.id, 'dueAt', t.due_at, 'status', t.status) FROM tasks t WHERE t.id = s.task_id) AS task
  FROM saved_items s`;

/** Timestamps come back from pg as Date objects; the shared code compares ISO strings. */
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : (v as string | null));
const toItem = (r: Record<string, unknown>): SavedItem => {
  const i = camel<SavedItem>(r);
  return { ...i, createdAt: iso(i.createdAt)!, doneAt: iso(i.doneAt) };
};

async function one(db: Db, id: string): Promise<SavedItem> {
  const r = await db.one(`${SELECT} WHERE s.id = $1`, [id]);
  if (!r) throw notFound('Saved item');
  return toItem(r);
}

/** Tags without "#", empty ones or repeats (the first spelling wins), at most 10. */
function cleanTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const t = raw.trim().replace(/^#/, '');
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push(t);
    }
  }
  return out.slice(0, 10);
}

/** Save a link or idea. A missing title comes from the link's preview (or the note); a missing day from the note. */
export async function saveItem(db: Db, userId: string, tz: string, input: z.infer<typeof SavedItemInput>): Promise<SavedItem> {
  const url = input.url ?? extractUrl(input.note) ?? null;
  const preview = url ? await linkPreview(url) : null;
  const when = input.tryOn === undefined ? tryWhen(input.note, { now: new Date(), timeZone: tz }) : null;
  const tryOn = input.tryOn !== undefined ? input.tryOn : (when?.date ?? null);
  const tryAt = input.tryAt !== undefined ? input.tryAt : (when?.time ?? null);
  const note = input.note && url ? input.note.replace(url, '').trim() || null : (input.note ?? null);
  const title = (input.title || preview?.title || (note && !url ? note.split(/[.\n]/)[0] : null) || (url ? shortLink(url) : null) || 'Saved idea').slice(0, 200);
  const row = await db.one<{ id: string }>(
    `INSERT INTO saved_items (user_id, url, title, note, tags, site, thumbnail_url, try_on, try_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [userId, url, title, note, cleanTags(input.tags ?? []), siteOf(url), preview?.thumbnailUrl ?? null, tryOn, tryAt],
  );
  return one(db, row!.id);
}

/** Ideas that fit a day: saved for that day first, then undated ones (newest first). */
export async function ideasFor(db: Db, date: string, limit = 3): Promise<IdeaSuggestion[]> {
  const rows = (await db.query(`${SELECT} WHERE s.status = 'to_try' OR (s.status = 'planned' AND s.task_id IS NULL) ORDER BY s.created_at DESC LIMIT 100`)).map(toItem);
  return ideasForDay(rows, date, limit).map((i) => ({ id: i.id, title: i.title, note: i.note, url: i.url, site: i.site, thumbnailUrl: i.thumbnailUrl, tags: i.tags, tryOn: i.tryOn, tryAt: i.tryAt, reason: i.reason }));
}

/** Everything still to try: upcoming days first (soonest first), then the rest newest first. */
export async function openIdeas(db: Db, today: string, limit = 6): Promise<IdeaSuggestion[]> {
  const rows = (await db.query(`${SELECT} WHERE s.status = 'to_try' OR (s.status = 'planned' AND s.task_id IS NULL) ORDER BY s.created_at DESC LIMIT 100`)).map(toItem);
  const key = (i: SavedItem) => (i.tryOn && i.tryOn >= today ? i.tryOn : '9999');
  return rows
    .sort((a, b) => key(a).localeCompare(key(b)) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
    .map((i) => ({ id: i.id, title: i.title, note: i.note, url: i.url, site: i.site, thumbnailUrl: i.thumbnailUrl, tags: i.tags, tryOn: i.tryOn, tryAt: i.tryAt, reason: i.tryOn === today ? 'for_day' : 'someday' }));
}

/** Make an idea a task: due on its day (at its time, or the end of your day), with the note and link. */
export async function planIdea(db: Db, userId: string, tz: string, id: string, input: { date?: string; time?: string | null } = {}): Promise<SavedItem> {
  const item = await one(db, id);
  if (item.status === 'tried') throw badRequest('You already tried this one');
  if (item.taskId && item.task?.status === 'pending') return item;
  const today = localDate(new Date(), tz);
  const date = input.date ?? (item.tryOn && item.tryOn >= today ? item.tryOn : today);
  const time = input.time !== undefined ? input.time : item.tryAt;
  const prefs = await getPreferences(db, userId);
  let due = atLocalTime(date, time ?? prefs.dayEnd, tz);
  if (due.getTime() <= Date.now()) due = atLocalTime(date, '23:59', tz);
  if (due.getTime() <= Date.now()) throw badRequest('That day has passed — pick a later day');
  const task = await createTask(
    db,
    userId,
    TaskInput.parse({
      title: `Try: ${item.title}`.slice(0, 200),
      description: [item.note, item.url].filter(Boolean).join('\n\n') || null,
      dueAt: due.toISOString(),
      // A time you gave becomes a slot on the day; otherwise Plan My Day can fit it in.
      scheduledStart: time ? due.toISOString() : null,
      estimateMinutes: time ? 60 : null,
    }),
    tz,
  );
  await db.query("UPDATE saved_items SET task_id = $2, status = 'planned', try_on = $3 WHERE id = $1", [id, task.id, date]);
  return one(db, id);
}

const ListQuery = z.object({ status: z.enum(['to_try', 'planned', 'tried', 'all']).default('all'), tag: z.string().trim().max(30).optional() });

route('savedList', ['GET'], 'saved', async (ctx) => {
  const q = ctx.queryAs(ListQuery);
  const data = await ctx.db(async (db) => {
    const rows = (await db.query(`${SELECT} ${q.tag ? 'WHERE lower($1) = ANY (SELECT lower(x) FROM unnest(s.tags) x)' : ''} ORDER BY s.created_at DESC LIMIT 300`, q.tag ? [q.tag] : [])).map(toItem);
    return q.status === 'all' ? rows : rows.filter((r) => r.status === q.status);
  });
  return { data };
});

route(
  'savedPreview',
  ['POST'],
  'saved/preview',
  async (ctx) => {
    const { url } = await ctx.body(LinkPreviewInput);
    return { data: await linkPreview(url) };
  },
  { rateLimit: { limit: 30, windowSec: 60 } },
);

route(
  'savedCreate',
  ['POST'],
  'saved',
  async (ctx) => {
    const input = await ctx.body(SavedItemInput);
    const data = await ctx.db((db) => saveItem(db, ctx.user.id, ctx.user.timezone, input));
    return { status: 201, data };
  },
  { rateLimit: { limit: 60, windowSec: 60 } },
);

route('savedUpdate', ['PUT'], 'saved/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(SavedItemPatch);
  const data = await ctx.db(async (db) => {
    const sets: string[] = [];
    const values: unknown[] = [id];
    const set = (col: string, v: unknown) => {
      values.push(v);
      sets.push(`${col} = $${values.length}`);
    };
    if (input.url !== undefined) {
      set('url', input.url);
      set('site', siteOf(input.url));
    }
    if (input.title !== undefined) {
      if (!input.title) throw badRequest('A title is needed');
      set('title', input.title);
    }
    if (input.note !== undefined) set('note', input.note);
    if (input.tags !== undefined) set('tags', cleanTags(input.tags));
    if (input.tryOn !== undefined) set('try_on', input.tryOn);
    if (input.tryAt !== undefined) set('try_at', input.tryAt);
    if (input.status !== undefined) {
      set('status', input.status);
      sets.push(input.status === 'tried' ? 'done_at = coalesce(done_at, now())' : 'done_at = NULL');
    }
    if (sets.length && !(await db.query(`UPDATE saved_items SET ${sets.join(', ')} WHERE id = $1 RETURNING id`, values)).length) throw notFound('Saved item');
    // Marking it tried finishes its task too.
    if (input.status === 'tried') await db.query("UPDATE tasks SET status = 'completed', completed_at = coalesce(completed_at, now()) WHERE id = (SELECT task_id FROM saved_items WHERE id = $1) AND status = 'pending'", [id]);
    return one(db, id);
  });
  return { data };
});

route('savedDelete', ['DELETE'], 'saved/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM saved_items WHERE id = $1 RETURNING id', [id])).length) throw notFound('Saved item');
  });
});

route('savedTask', ['POST'], 'saved/{id}/task', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(SavedTaskInput);
  const data = await ctx.db((db) => planIdea(db, ctx.user.id, ctx.user.timezone, id, input));
  return { status: 201, data };
});

route('savedIdeas', ['GET'], 'saved/ideas', async (ctx) => {
  const { date, limit } = ctx.queryAs(z.object({ date: IsoDate.optional(), limit: z.coerce.number().int().min(1).max(10).default(3) }));
  return { data: await ctx.db((db) => ideasFor(db, date ?? localDate(new Date(), ctx.user.timezone), limit)) };
});
