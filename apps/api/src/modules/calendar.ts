import { z } from 'zod';
import {
  CalendarEventInput,
  CalendarEventPatch,
  IsoDate,
  IsoDateTime,
  RRuleString,
  expandOccurrences,
  rangeUtc,
  type CalendarEvent,
  type EventOccurrence,
  type PhotoRef,
} from '@lp/shared';
import { route, uuidParam } from '../core/http';
import { buildUpdate, camel, type Db } from '../core/db';
import { badRequest, notFound } from '../core/errors';
import { photoRefsFor } from './photos';

const COLS = {
  title: 'title',
  description: 'description',
  location: 'location',
  kind: 'kind',
  category: 'category',
  startAt: 'start_at',
  endAt: 'end_at',
  allDay: 'all_day',
  rrule: 'rrule',
};

type Row = Record<string, unknown> & { id: string; start_at: Date; end_at: Date; rrule: string | null };

function toEvent(row: Row, photos: PhotoRef[] = []): CalendarEvent {
  const e = camel<CalendarEvent>(row);
  return { ...e, photos };
}

/** Occurrences of all events overlapping [start, end). Used by calendar, dashboard, diary, planner. */
export async function eventOccurrences(
  db: Db,
  timeZone: string,
  start: Date,
  end: Date,
  filters: { q?: string; category?: string; withPhotos?: boolean } = {},
): Promise<EventOccurrence[]> {
  const params: unknown[] = [start, end];
  let where = '((rrule IS NULL AND start_at < $2 AND end_at >= $1) OR (rrule IS NOT NULL AND start_at < $2))';
  if (filters.q) {
    params.push(`%${filters.q}%`);
    where += ` AND (title ILIKE $${params.length} OR description ILIKE $${params.length} OR location ILIKE $${params.length})`;
  }
  if (filters.category) {
    params.push(filters.category);
    where += ` AND category = $${params.length}`;
  }
  const rows = await db.query<Row>(`SELECT * FROM calendar_events WHERE ${where} ORDER BY start_at LIMIT 5000`, params);
  const photos = filters.withPhotos === false ? new Map<string, PhotoRef[]>() : await photoRefsFor(db, rows.map((r) => r.id));
  const out: EventOccurrence[] = [];
  for (const r of rows) {
    const ev = toEvent(r, photos.get(r.id) ?? []);
    for (const o of expandOccurrences({ start: r.start_at, end: r.end_at, rrule: r.rrule, timeZone, rangeStart: start, rangeEnd: end, limit: 500 })) {
      out.push({ ...ev, occurrenceStart: o.start.toISOString(), occurrenceEnd: o.end.toISOString(), recurring: Boolean(r.rrule) });
    }
  }
  return out.sort((a, b) => a.occurrenceStart.localeCompare(b.occurrenceStart));
}

/** Timed (non-all-day) occurrences overlapping a candidate interval — for conflict warnings. */
export async function findEventConflicts(
  db: Db,
  timeZone: string,
  candidate: { startAt: string; endAt: string; rrule?: string | null; excludeId?: string },
): Promise<{ id: string; title: string; start: string; end: string }[]> {
  const s = new Date(candidate.startAt);
  const e = new Date(candidate.endAt);
  if (e <= s) return [];
  // For recurring candidates, check the next 60 days of their occurrences.
  const horizonEnd = candidate.rrule ? new Date(s.getTime() + 60 * 86_400_000) : e;
  const mine = expandOccurrences({ start: s, end: e, rrule: candidate.rrule, timeZone, rangeStart: s, rangeEnd: horizonEnd, limit: 200 });
  const existing = (await eventOccurrences(db, timeZone, s, new Date(horizonEnd.getTime() + (e.getTime() - s.getTime())), { withPhotos: false }))
    .filter((o) => !o.allDay && o.id !== candidate.excludeId);
  const hits = new Map<string, { id: string; title: string; start: string; end: string }>();
  for (const m of mine) {
    for (const o of existing) {
      if (new Date(o.occurrenceStart) < m.end && m.start < new Date(o.occurrenceEnd)) {
        hits.set(`${o.id}:${o.occurrenceStart}`, { id: o.id, title: o.title, start: o.occurrenceStart, end: o.occurrenceEnd });
      }
    }
  }
  return [...hits.values()].slice(0, 10);
}

async function linkPhotos(db: Db, userId: string, eventId: string, photoIds: string[] | undefined) {
  if (!photoIds) return;
  await db.query('DELETE FROM photo_events WHERE event_id = $1', [eventId]);
  if (!photoIds.length) return;
  // FK checks bypass RLS, so explicitly keep only photos this user can see.
  const owned = await db.query<{ id: string }>('SELECT id FROM photos WHERE id = ANY($1::uuid[])', [photoIds]);
  for (const p of owned) {
    await db.query('INSERT INTO photo_events (photo_id, event_id, user_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [p.id, eventId, userId]);
  }
}

export async function getEvent(db: Db, id: string): Promise<CalendarEvent> {
  const row = await db.one<Row>('SELECT * FROM calendar_events WHERE id = $1', [id]);
  if (!row) throw notFound('Event');
  const photos = await photoRefsFor(db, [id]);
  return toEvent(row, photos.get(id) ?? []);
}

export async function createEvent(db: Db, userId: string, input: CalendarEventInput): Promise<CalendarEvent> {
  const row = await db.one<Row>(
    `INSERT INTO calendar_events (user_id, title, description, location, kind, category, start_at, end_at, all_day, rrule)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [userId, input.title, input.description ?? null, input.location ?? null, input.kind, input.category, input.startAt, input.endAt, input.allDay, input.rrule ?? null],
  );
  await linkPhotos(db, userId, row!.id, input.photoIds);
  return getEvent(db, row!.id);
}

/** Same title starting at the same instant — used to avoid silent duplicates (e.g. from the assistant). */
export async function findDuplicateEvent(db: Db, title: string, startAt: string) {
  return db.one<{ id: string; title: string }>(
    'SELECT id, title FROM calendar_events WHERE lower(title) = lower($1) AND start_at = $2 LIMIT 1',
    [title, startAt],
  );
}

const RangeQuery = z.object({ from: IsoDate, to: IsoDate, q: z.string().max(100).optional(), category: z.string().max(40).optional() });

route('calendarList', ['GET'], 'calendar/events', async (ctx) => {
  const q = ctx.queryAs(RangeQuery);
  if (q.to < q.from) throw badRequest('`to` must be on or after `from`');
  if ((Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 > 400) throw badRequest('Range too large (max 400 days)');
  const { start, end } = rangeUtc(q.from, q.to, ctx.user.timezone);
  const data = await ctx.db((db) => eventOccurrences(db, ctx.user.timezone, start, end, { q: q.q, category: q.category }));
  return { data };
});

route('calendarGet', ['GET'], 'calendar/events/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  return { data: await ctx.db((db) => getEvent(db, id)) };
});

route('calendarCreate', ['POST'], 'calendar/events', async (ctx) => {
  const input = await ctx.body(CalendarEventInput);
  const result = await ctx.db(async (db) => {
    const conflicts = input.allDay ? [] : await findEventConflicts(db, ctx.user.timezone, input);
    return { event: await createEvent(db, ctx.user.id, input), conflicts };
  });
  return { status: 201, data: result.event, meta: { conflicts: result.conflicts } };
});

route('calendarUpdate', ['PUT'], 'calendar/events/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(CalendarEventPatch);
  const data = await ctx.db(async (db) => {
    const current = await db.one<Row>('SELECT * FROM calendar_events WHERE id = $1', [id]);
    if (!current) throw notFound('Event');
    const merged = { startAt: input.startAt ?? current.start_at.toISOString(), endAt: input.endAt ?? current.end_at.toISOString() };
    if (new Date(merged.endAt) < new Date(merged.startAt)) throw badRequest('End must be after start');
    const { sql, values } = buildUpdate(input, COLS, 2);
    if (sql) await db.query(`UPDATE calendar_events SET ${sql} WHERE id = $1`, [id, ...values]);
    await linkPhotos(db, ctx.user.id, id, input.photoIds);
    return getEvent(db, id);
  });
  return { data };
});

route('calendarDelete', ['DELETE'], 'calendar/events/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    const r = await db.query('DELETE FROM calendar_events WHERE id = $1 RETURNING id', [id]);
    if (!r.length) throw notFound('Event');
  });
});

const ConflictQuery = z.object({
  startAt: IsoDateTime,
  endAt: IsoDateTime,
  rrule: RRuleString.optional().nullable(),
  excludeId: z.uuid().optional(),
});
route('calendarConflicts', ['POST'], 'calendar/conflicts', async (ctx) => {
  const input = await ctx.body(ConflictQuery);
  return { data: await ctx.db((db) => findEventConflicts(db, ctx.user.timezone, input)) };
});
