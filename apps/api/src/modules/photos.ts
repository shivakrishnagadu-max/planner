import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import sharp from 'sharp';
import { IsoDate, MAX_PHOTO_BYTES, MAX_PHOTOS_PER_DAY, PhotoMetaInput, PhotoPatch, PhotoCategory, type Photo, type PhotoRef } from '@lp/shared';
import { route, uuidParam } from '../core/http';
import { buildUpdate, camel, type Db } from '../core/db';
import { badRequest, conflict, notFound } from '../core/errors';
import { deleteBlobs, putBlob, signedUrl } from '../core/storage';
import { storageConfigured } from '../core/config';

type Row = Record<string, unknown> & { id: string; blob_path: string; thumb_path: string };

export async function toPhoto(row: Row, eventIds: string[] = []): Promise<Photo> {
  const p = camel<Record<string, unknown>>(row);
  return {
    id: row.id,
    caption: (p.caption as string) ?? null,
    takenOn: p.takenOn as string,
    category: p.category as string,
    pinned: p.pinned as boolean,
    width: (p.width as number) ?? null,
    height: (p.height as number) ?? null,
    contentType: p.contentType as string,
    sizeBytes: p.sizeBytes as number,
    url: await signedUrl(row.blob_path),
    thumbUrl: await signedUrl(row.thumb_path),
    eventIds,
    createdAt: (p.createdAt as Date).toISOString(),
  };
}

export async function toPhotos(db: Db, rows: Row[]): Promise<Photo[]> {
  if (!rows.length) return [];
  const links = await db.query<{ photo_id: string; event_id: string }>(
    'SELECT photo_id, event_id FROM photo_events WHERE photo_id = ANY($1::uuid[])',
    [rows.map((r) => r.id)],
  );
  const byPhoto = new Map<string, string[]>();
  for (const l of links) byPhoto.set(l.photo_id, [...(byPhoto.get(l.photo_id) ?? []), l.event_id]);
  return Promise.all(rows.map((r) => toPhoto(r, byPhoto.get(r.id))));
}

/** Thumbnails for a set of calendar events. */
export async function photoRefsFor(db: Db, eventIds: string[]): Promise<Map<string, PhotoRef[]>> {
  const out = new Map<string, PhotoRef[]>();
  if (!eventIds.length || !storageConfigured()) return out;
  const rows = await db.query<{ event_id: string; id: string; caption: string | null; blob_path: string; thumb_path: string }>(
    `SELECT pe.event_id, p.id, p.caption, p.blob_path, p.thumb_path
     FROM photo_events pe JOIN photos p ON p.id = pe.photo_id
     WHERE pe.event_id = ANY($1::uuid[]) ORDER BY p.taken_on`,
    [eventIds],
  );
  for (const r of rows) {
    const ref = { id: r.id, caption: r.caption, thumbUrl: await signedUrl(r.thumb_path), url: await signedUrl(r.blob_path) };
    out.set(r.event_id, [...(out.get(r.event_id) ?? []), ref]);
  }
  return out;
}

export async function photosOnDate(db: Db, date: string): Promise<Photo[]> {
  return toPhotos(db, await db.query<Row>('SELECT * FROM photos WHERE taken_on = $1 ORDER BY created_at', [date]));
}

const SUPPORTED_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif']);

const fullDay = () => conflict(`You can add up to ${MAX_PHOTOS_PER_DAY} photos a day. Remove one from that day to add another.`);

/** At most MAX_PHOTOS_PER_DAY photos per journal day. Locks the day so two uploads at once can't both get in. */
async function assertRoomOn(db: Db, userId: string, date: string, exceptId?: string) {
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`photos:${userId}:${date}`]);
  const r = await db.one<{ n: number }>('SELECT count(*)::int AS n FROM photos WHERE taken_on = $1 AND ($2::uuid IS NULL OR id <> $2::uuid)', [date, exceptId ?? null]);
  if ((r?.n ?? 0) >= MAX_PHOTOS_PER_DAY) throw fullDay();
}

route(
  'photosUpload',
  ['POST'],
  'photos/upload',
  async (ctx) => {
    const length = Number(ctx.req.headers.get('content-length') ?? 0);
    if (Number.isFinite(length) && length > MAX_PHOTO_BYTES + 1_048_576) throw badRequest('Image is too large (max 15 MB)');
    let form: FormData;
    try {
      form = (await ctx.req.formData()) as unknown as FormData;
    } catch {
      throw badRequest('Upload must be multipart/form-data');
    }
    const file = form.get('file');
    if (!file || typeof file === 'string') throw badRequest('Attach an image in the "file" field');
    const blob = file as Blob;
    if (blob.size > MAX_PHOTO_BYTES) throw badRequest(`Image is too large (max ${MAX_PHOTO_BYTES / 1024 / 1024} MB)`);
    if (blob.size === 0) throw badRequest('Image is empty');
    const meta = PhotoMetaInput.parse({
      caption: form.get('caption') || null,
      takenOn: form.get('takenOn'),
      category: form.get('category') || undefined,
      pinned: form.get('pinned') === 'true',
      eventId: form.get('eventId') || null,
    });

    // Cheap check first, so a full day costs no image processing or storage.
    await ctx.db((db) => assertRoomOn(db, ctx.user.id, meta.takenOn));

    const input = Buffer.from(await blob.arrayBuffer());
    // Validate by decoding the actual bytes — never trust the declared content type.
    let info: { format?: string };
    try {
      info = await sharp(input, { limitInputPixels: 80_000_000 }).metadata();
    } catch {
      throw badRequest('That file is not a supported image');
    }
    if (!info.format || !SUPPORTED_FORMATS.has(info.format)) throw badRequest('Supported formats: JPEG, PNG, WebP, GIF');

    // Re-encode: applies EXIF orientation and strips metadata (including GPS location).
    const display = await sharp(input, { animated: false, limitInputPixels: 80_000_000 }).rotate().resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
    const thumb = await sharp(input, { animated: false, limitInputPixels: 80_000_000 }).rotate().resize({ width: 480, height: 480, fit: 'cover' }).webp({ quality: 74 }).toBuffer();

    const id = randomUUID();
    const base = `${ctx.user.id}/${id}`;
    await putBlob(`${base}/display.webp`, display.data, 'image/webp');
    await putBlob(`${base}/thumb.webp`, thumb, 'image/webp');

    try {
      const data = await ctx.db(async (db) => {
        await assertRoomOn(db, ctx.user.id, meta.takenOn);
        const row = await db.one<Row>(
          `INSERT INTO photos (id, user_id, blob_path, thumb_path, content_type, size_bytes, width, height, caption, taken_on, category, pinned)
           VALUES ($1,$2,$3,$4,'image/webp',$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
          [id, ctx.user.id, `${base}/display.webp`, `${base}/thumb.webp`, display.data.length, display.info.width, display.info.height, meta.caption ?? null, meta.takenOn, meta.category, meta.pinned],
        );
        if (meta.eventId) {
          const ev = await db.one('SELECT id FROM calendar_events WHERE id = $1', [meta.eventId]);
          if (!ev) throw notFound('Event');
          await db.query('INSERT INTO photo_events (photo_id, event_id, user_id) VALUES ($1,$2,$3)', [id, meta.eventId, ctx.user.id]);
        }
        return (await toPhotos(db, [row!]))[0];
      });
      return { status: 201, data };
    } catch (e) {
      await deleteBlobs([`${base}/display.webp`, `${base}/thumb.webp`]);
      throw e;
    }
  },
  { rateLimit: { limit: 60, windowSec: 300 } },
);

const ListQuery = z.object({
  from: IsoDate.optional(),
  to: IsoDate.optional(),
  category: PhotoCategory.optional(),
  q: z.string().max(100).optional(),
  pinned: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(40),
});

route('photosList', ['GET'], 'photos', async (ctx) => {
  const q = ctx.queryAs(ListQuery);
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (q.from) add('taken_on >= ?', q.from);
  if (q.to) add('taken_on <= ?', q.to);
  if (q.category) add('category = ?', q.category);
  if (q.q) add('caption ILIKE ?', `%${q.q}%`);
  if (q.pinned) add('pinned = ?', q.pinned === 'true');
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const result = await ctx.db(async (db) => {
    const total = (await db.one<{ n: number }>(`SELECT count(*)::int AS n FROM photos ${w}`, params))!.n;
    const rows = await db.query<Row>(
      `SELECT * FROM photos ${w} ORDER BY taken_on DESC, created_at DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`,
      params,
    );
    return { total, items: await toPhotos(db, rows) };
  });
  return { data: result.items, meta: { page: q.page, pageSize: q.pageSize, total: result.total } };
});

route('photosOnThisDay', ['GET'], 'photos/on-this-day', async (ctx) => {
  const date = IsoDate.parse(ctx.query.get('date'));
  const md = date.slice(5);
  const data = await ctx.db(async (db) =>
    toPhotos(
      db,
      await db.query<Row>(
        `SELECT * FROM photos WHERE to_char(taken_on, 'MM-DD') = $1 AND taken_on < $2::date ORDER BY taken_on DESC LIMIT 30`,
        [md, date],
      ),
    ),
  );
  return { data };
});

route('photosUpdate', ['PUT'], 'photos/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(PhotoPatch);
  const data = await ctx.db(async (db) => {
    if (input.takenOn) await assertRoomOn(db, ctx.user.id, input.takenOn, id);
    const { sql, values } = buildUpdate(input, { caption: 'caption', takenOn: 'taken_on', category: 'category', pinned: 'pinned' }, 2);
    if (sql) await db.query(`UPDATE photos SET ${sql} WHERE id = $1`, [id, ...values]);
    const row = await db.one<Row>('SELECT * FROM photos WHERE id = $1', [id]);
    if (!row) throw notFound('Photo');
    if (input.eventId !== undefined) {
      await db.query('DELETE FROM photo_events WHERE photo_id = $1', [id]);
      if (input.eventId) {
        const ev = await db.one('SELECT id FROM calendar_events WHERE id = $1', [input.eventId]);
        if (!ev) throw notFound('Event');
        await db.query('INSERT INTO photo_events (photo_id, event_id, user_id) VALUES ($1,$2,$3)', [id, input.eventId, ctx.user.id]);
      }
    }
    return (await toPhotos(db, [row]))[0];
  });
  return { data };
});

route('photosDelete', ['DELETE'], 'photos/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const row = await ctx.db(async (db) => {
    const r = await db.one<Row>('DELETE FROM photos WHERE id = $1 RETURNING *', [id]);
    if (!r) throw notFound('Photo');
    return r;
  });
  await deleteBlobs([row.blob_path, row.thumb_path, row.original_path as string | null]);
});
