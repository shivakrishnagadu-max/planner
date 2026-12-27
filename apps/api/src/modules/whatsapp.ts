/**
 * Daily WhatsApp good-morning message (Meta WhatsApp Cloud API), included with paid plans.
 *  - Connecting: we show a wa.me link carrying a one-time code. The signed webhook receives it from
 *    the person's own WhatsApp, which proves the number is theirs and records the opt-in.
 *  - Sending: a timer calls dispatchMorningMessages every minute. Each person gets one approved
 *    template message a day at their own local time. STOP and START work from the chat.
 *  - Consent: nothing connects or sends without the "whatsapp" privacy choice. It is checked again
 *    at every send, so withdrawing it stops the messages at once.
 */
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import {
  WhatsAppSettingsInput,
  dayRangeUtc,
  localDate,
  morningVariables,
  quoteForDate,
  renderMorningMessage,
  toWallClock,
  type MorningDigest,
  type WhatsAppLink,
  type WhatsAppStatus,
} from '@lp/shared';
import { route } from '../core/http';
import { config, whatsappConfigured } from '../core/config';
import { badRequest, forbidden, notFound, unavailable } from '../core/errors';
import { withSystem, withUser, type Db } from '../core/db';
import { consentSql } from '../core/consents';
import { getEntitlement } from './billing';
import { eventOccurrences } from './calendar';

const CONSENT_NEEDED = 'Turn on "WhatsApp reminders" under Settings → Privacy choices first';
const LINK_MINUTES = 15;
/** After downtime a good morning may be this late; later than that it waits for tomorrow. */
const LATE_MINUTES = 120;
const MAX_ATTEMPTS = 3;
const PARALLEL = 5;
// No 0/O/1/I, so a code that gets retyped still works.
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// ---------- pure helpers (exported for tests) ----------

/** Meta signs the raw body: "sha256=" + HMAC_SHA256(body, app secret). */
export function verifyMetaSignature(appSecret: string, rawBody: string, header: string): boolean {
  const expected = Buffer.from(`sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`);
  const actual = Buffer.from(header.trim());
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function isDue(now: Date, timeZone: string, sendAt: string): boolean {
  const w = toWallClock(now, timeZone);
  const [h, m] = sendAt.split(':').map(Number) as [number, number];
  const late = w.hour * 60 + w.minute - (h * 60 + m);
  return late >= 0 && late < LATE_MINUTES;
}

export type InboundCommand = { kind: 'link'; code: string } | { kind: 'stop' } | { kind: 'start' } | null;

export function parseCommand(text: string): InboundCommand {
  const code = /\bDAYVUNE-([A-Z0-9]{8})\b/i.exec(text)?.[1];
  if (code) return { kind: 'link', code: code.toUpperCase() };
  const word = text.trim().toLowerCase().replace(/[.!]+$/, '');
  if (['stop', 'unsubscribe', 'cancel'].includes(word)) return { kind: 'stop' };
  if (word === 'start') return { kind: 'start' };
  return null;
}

interface WebhookValue {
  metadata?: { phone_number_id?: string };
  messages?: { from?: string; from_user_id?: string; type?: string; text?: { body?: string } }[];
  statuses?: { id?: string; status?: string; errors?: { code?: number; title?: string }[] }[];
}

/** Changes addressed to our own business number. */
export function webhookValues(event: unknown, phoneNumberId: string): WebhookValue[] {
  const e = event as { entry?: { changes?: { field?: string; value?: WebhookValue }[] }[] } | null;
  return (e?.entry ?? [])
    .flatMap((x) => x.changes ?? [])
    .filter((c) => c.field === 'messages' && c.value?.metadata?.phone_number_id === phoneNumberId)
    .map((c) => c.value!);
}

// ---------- sending ----------

interface Address {
  phone: string | null;
  waUserId: string | null;
}

class SendError extends Error {
  constructor(
    message: string,
    public retryable: boolean,
  ) {
    super(message);
  }
}

async function send(to: Address, content: Record<string, unknown>): Promise<string> {
  const { apiBase, phoneNumberId, accessToken } = config.whatsapp;
  let res: Response;
  try {
    res = await fetch(`${apiBase}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        ...(to.phone ? { to: to.phone } : { recipient: to.waUserId }),
        ...content,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    // It may have gone out before the connection dropped: never risk a second good morning.
    throw new SendError('No answer from WhatsApp', false);
  }
  const json = (await res.json().catch(() => null)) as { messages?: { id?: string }[]; error?: { code?: number; message?: string } } | null;
  const id = json?.messages?.[0]?.id;
  if (res.ok && id) return id;
  throw new SendError(`WhatsApp ${res.status}${json?.error ? ` (${json.error.code}): ${json.error.message}` : ''}`.slice(0, 500), res.status === 429 || res.status >= 500);
}

/** Free-form replies are allowed because the person has just written to us. */
const reply = (to: Address, body: string) => send(to, { type: 'text', text: { body } });

async function buildDigest(db: Db, userId: string, now: Date): Promise<MorningDigest> {
  const u = (await db.one<{ display_name: string; timezone: string }>('SELECT display_name, timezone FROM users WHERE id = $1', [userId]))!;
  const date = localDate(now, u.timezone);
  const { start, end } = dayRangeUtc(date, u.timezone);
  const events = await eventOccurrences(db, u.timezone, now, end, { withPhotos: false });
  const tasks = await db.query<{ title: string; overdue: boolean }>(
    `SELECT title, coalesce(scheduled_start, due_at) < $1 AS overdue FROM tasks
     WHERE status = 'pending' AND coalesce(scheduled_start, due_at) < $2
     ORDER BY is_top_priority DESC, CASE priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END DESC,
       coalesce(scheduled_start, due_at)`,
    [start, end],
  );
  // Medicine names are health data and WhatsApp shows messages on the lock screen, so leave them out.
  const reminders = await db.query<{ title: string; at: Date }>(
    `SELECT CASE WHEN medicine_id IS NULL THEN title ELSE 'Medicine' END AS title, coalesce(snoozed_until, next_fire_at) AS at
     FROM reminders WHERE status = 'active' AND coalesce(snoozed_until, next_fire_at) >= $1 AND coalesce(snoozed_until, next_fire_at) < $2
     ORDER BY 2`,
    [now, end],
  );
  return {
    name: u.display_name,
    quote: quoteForDate(date),
    timeZone: u.timezone,
    events: events.map((e) => ({ title: e.title, start: e.occurrenceStart, allDay: e.allDay })),
    tasks,
    reminders: reminders.map((r) => ({ title: r.title, at: r.at.toISOString() })),
  };
}

interface Candidate {
  user_id: string;
  phone: string | null;
  wa_user_id: string | null;
  send_at: string;
  timezone: string;
}

async function sendMorning(c: Candidate, now: Date): Promise<{ sent: boolean; error: string | null }> {
  const variables = morningVariables(await withUser(c.user_id, (db) => buildDigest(db, c.user_id, now)));
  // Claim the day in its own transaction before sending, so overlapping runs can't both send.
  const claim = await withSystem((db) =>
    db.one<{ id: string; attempts: number }>(
      `INSERT INTO whatsapp_deliveries (user_id, send_date) VALUES ($1, $2)
       ON CONFLICT (user_id, send_date) DO UPDATE SET status = 'sending', attempts = whatsapp_deliveries.attempts + 1
         WHERE whatsapp_deliveries.status = 'retry'
       RETURNING id, attempts`,
      [c.user_id, localDate(now, c.timezone)],
    ),
  );
  if (!claim) return { sent: false, error: null }; // another run has it
  let messageId: string | null = null;
  let status = 'sent';
  let error: string | null = null;
  try {
    messageId = await send(
      { phone: c.phone, waUserId: c.wa_user_id },
      {
        type: 'template',
        template: {
          name: config.whatsapp.template,
          language: { code: config.whatsapp.templateLanguage },
          components: [{ type: 'body', parameters: variables.map((text) => ({ type: 'text', text })) }],
        },
      },
    );
  } catch (err) {
    status = err instanceof SendError && err.retryable && claim.attempts < MAX_ATTEMPTS ? 'retry' : 'failed';
    error = (err as Error).message;
  }
  await withSystem((db) =>
    db.query('UPDATE whatsapp_deliveries SET status = $2, message_id = $3, error = $4 WHERE id = $1', [claim.id, status, messageId, error]),
  );
  return { sent: status === 'sent', error };
}

/** Send every good morning that is due now. One person's failure never blocks the others. */
export async function dispatchMorningMessages(now = new Date()): Promise<{ sent: number; errors: string[] }> {
  const out = { sent: 0, errors: [] as string[] };
  if (!whatsappConfigured()) return out;
  const rows = await withSystem((db) =>
    db.query<Candidate & { done_on: string | null }>(
      `SELECT s.user_id, s.phone, s.wa_user_id, to_char(s.send_at, 'HH24:MI') AS send_at, u.timezone,
              (SELECT max(d.send_date) FROM whatsapp_deliveries d WHERE d.user_id = s.user_id AND d.status <> 'retry') AS done_on
       FROM whatsapp_subscriptions s
       JOIN users u ON u.id = s.user_id
       JOIN user_entitlements e ON e.user_id = s.user_id
       WHERE s.enabled AND s.linked_at IS NOT NULL AND ${consentSql('s.user_id', 'whatsapp')}
         AND e.plan <> 'free' AND e.status = 'active' AND e.period_end > $1`,
      [now],
    ),
  );
  // Time zones are worked out here, not in SQL, so every module agrees on what "today" is.
  const due = rows.filter((r) => isDue(now, r.timezone, r.send_at) && r.done_on !== localDate(now, r.timezone));
  for (let i = 0; i < due.length; i += PARALLEL) {
    const results = await Promise.allSettled(due.slice(i, i + PARALLEL).map((c) => sendMorning(c, now)));
    for (const r of results) {
      if (r.status === 'rejected') out.errors.push(String(r.reason));
      else if (r.value.error) out.errors.push(r.value.error);
      else if (r.value.sent) out.sent++;
    }
  }
  return out;
}

// ---------- settings routes ----------

const consented = async (db: Db, userId: string) => (await db.one<{ ok: boolean }>(`SELECT ${consentSql('$1', 'whatsapp')} AS ok`, [userId]))!.ok;

async function getStatus(db: Db, userId: string): Promise<WhatsAppStatus> {
  const s = await db.one<{ phone: string | null; enabled: boolean; send_at: string; linked_at: Date | null }>(
    "SELECT phone, enabled, to_char(send_at, 'HH24:MI') AS send_at, linked_at FROM whatsapp_subscriptions WHERE user_id = $1",
    [userId],
  );
  const last = await db.one<{ date: string; status: NonNullable<WhatsAppStatus['lastDelivery']>['status'] }>(
    'SELECT send_date AS date, status FROM whatsapp_deliveries WHERE user_id = $1 ORDER BY send_date DESC LIMIT 1',
    [userId],
  );
  const e = await getEntitlement(db, userId);
  return {
    configured: whatsappConfigured(),
    entitled: e.active && e.plan !== 'free',
    consented: await consented(db, userId),
    connected: Boolean(s?.linked_at),
    phoneHint: s?.linked_at && s.phone ? `•••• ${s.phone.slice(-4)}` : null,
    enabled: s?.enabled ?? false,
    sendAt: s?.send_at ?? '07:00',
    lastDelivery: last ?? null,
  };
}

route('whatsappGet', ['GET'], 'whatsapp', async (ctx) => ({ data: await ctx.db((db) => getStatus(db, ctx.user.id)) }));

/** Today's message, exactly as it would arrive now. */
route('whatsappPreview', ['GET'], 'whatsapp/preview', async (ctx) => {
  const digest = await ctx.db((db) => buildDigest(db, ctx.user.id, new Date()));
  return { data: { text: renderMorningMessage(morningVariables(digest)) } };
});

route(
  'whatsappLink',
  ['POST'],
  'whatsapp/link',
  async (ctx) => {
    if (!whatsappConfigured()) throw unavailable('WhatsApp messages are not set up yet. Please try again later.');
    const code = Array.from({ length: 8 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
    const expiresAt = new Date(Date.now() + LINK_MINUTES * 60_000);
    await ctx.db(async (db) => {
      const e = await getEntitlement(db, ctx.user.id);
      if (!e.active || e.plan === 'free') throw forbidden('The daily WhatsApp message is part of the paid plans');
      if (!(await consented(db, ctx.user.id))) throw forbidden(CONSENT_NEEDED);
      await db.query(
        `INSERT INTO whatsapp_subscriptions (user_id, link_code, link_expires_at, send_at)
         VALUES ($1, $2, $3, coalesce((SELECT day_start FROM user_preferences WHERE user_id = $1), '07:00'))
         ON CONFLICT (user_id) DO UPDATE SET link_code = EXCLUDED.link_code, link_expires_at = EXCLUDED.link_expires_at`,
        [ctx.user.id, code, expiresAt],
      );
    });
    const text = `Hi Dayvune! Please send me my good morning message. DAYVUNE-${code}`;
    const data: WhatsAppLink = {
      url: `https://wa.me/${config.whatsapp.businessNumber!.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`,
      expiresAt: expiresAt.toISOString(),
    };
    return { data };
  },
  { rateLimit: { limit: 10, windowSec: 600 } },
);

route('whatsappUpdate', ['PUT'], 'whatsapp', async (ctx) => {
  const input = await ctx.body(WhatsAppSettingsInput);
  const data = await ctx.db(async (db) => {
    if (input.enabled && !(await consented(db, ctx.user.id))) throw forbidden(CONSENT_NEEDED);
    const row = await db.one(
      `UPDATE whatsapp_subscriptions SET enabled = coalesce($2, enabled), send_at = coalesce($3::time, send_at)
       WHERE user_id = $1 AND linked_at IS NOT NULL RETURNING user_id`,
      [ctx.user.id, input.enabled ?? null, input.sendAt ?? null],
    );
    if (!row) throw notFound('WhatsApp connection');
    return getStatus(db, ctx.user.id);
  });
  return { data };
});

/** Disconnect: forgets the number. */
route('whatsappDelete', ['DELETE'], 'whatsapp', async (ctx) => {
  await ctx.db((db) => db.query('DELETE FROM whatsapp_subscriptions WHERE user_id = $1', [ctx.user.id]));
});

// ---------- webhook ----------

/** Apply one inbound message; returns the reply to send, if any. */
async function applyCommand(db: Db, from: Address, command: NonNullable<InboundCommand>): Promise<string | null> {
  if (command.kind === 'link') {
    const sub = await db.one<{ user_id: string }>(
      'SELECT user_id FROM whatsapp_subscriptions WHERE link_code = $1 AND link_expires_at > now() FOR UPDATE',
      [command.code],
    );
    if (!sub) return 'That code has expired. Open Dayvune → Settings → Good morning on WhatsApp to get a new one.';
    if (!(await consented(db, sub.user_id))) return `${CONSENT_NEEDED}, then connect again.`;
    // One WhatsApp, one account: connecting again elsewhere moves it.
    await db.query('DELETE FROM whatsapp_subscriptions WHERE user_id <> $1 AND (phone = $2 OR wa_user_id = $3)', [sub.user_id, from.phone, from.waUserId]);
    const row = await db.one<{ send_at: string }>(
      `UPDATE whatsapp_subscriptions SET phone = $2, wa_user_id = $3, enabled = true, linked_at = now(), link_code = NULL, link_expires_at = NULL
       WHERE user_id = $1 RETURNING to_char(send_at, 'HH24:MI') AS send_at`,
      [sub.user_id, from.phone, from.waUserId],
    );
    return `You're connected! ☀️ Your good morning message will arrive around ${row!.send_at} each day. Change the time in Dayvune settings, or reply STOP to turn it off.`;
  }
  const on = command.kind === 'start';
  const sub = await db.one<{ user_id: string }>(
    'SELECT user_id FROM whatsapp_subscriptions WHERE linked_at IS NOT NULL AND (phone = $1 OR wa_user_id = $2)',
    [from.phone, from.waUserId],
  );
  if (!sub) return null;
  if (on && !(await consented(db, sub.user_id))) return `${CONSENT_NEEDED}, then reply START.`;
  await db.query('UPDATE whatsapp_subscriptions SET enabled = $2 WHERE user_id = $1', [sub.user_id, on]);
  return on ? 'Good morning messages are back on. ☀️' : 'Good morning messages are off. Reply START any time to turn them back on.';
}

/** Meta's one-time check when the webhook address is saved. */
route(
  'whatsappWebhookVerify',
  ['GET'],
  'whatsapp/webhook',
  async (ctx) => {
    const { verifyToken } = config.whatsapp;
    if (!verifyToken || ctx.query.get('hub.mode') !== 'subscribe' || ctx.query.get('hub.verify_token') !== verifyToken) {
      throw forbidden();
    }
    return {
      raw: {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
        body: ctx.query.get('hub.challenge') ?? '',
      },
    };
  },
  { auth: false },
);

route(
  'whatsappWebhook',
  ['POST'],
  'whatsapp/webhook',
  async (ctx) => {
    const { appSecret, phoneNumberId } = config.whatsapp;
    if (!appSecret || !phoneNumberId) throw unavailable('Webhook is not configured');
    const rawBody = await ctx.req.text();
    if (!verifyMetaSignature(appSecret, rawBody, ctx.req.headers.get('x-hub-signature-256') ?? '')) {
      throw badRequest('Invalid webhook signature');
    }
    let event: unknown;
    try {
      event = JSON.parse(rawBody);
    } catch {
      throw badRequest('Webhook body must be valid JSON');
    }
    for (const value of webhookValues(event, phoneNumberId)) {
      for (const m of value.messages ?? []) {
        const from: Address = { phone: m.from ?? null, waUserId: m.from_user_id ?? null };
        const command = m.type === 'text' ? parseCommand(m.text?.body ?? '') : null;
        if (!command || (!from.phone && !from.waUserId)) continue;
        const answer = await withSystem((db) => applyCommand(db, from, command));
        // The change is saved; a lost reply must not make Meta resend the event.
        if (answer) await reply(from, answer).catch((err) => ctx.log.warn('WhatsApp reply failed', (err as Error).message));
      }
      for (const s of value.statuses ?? []) {
        if (!s.id || (s.status !== 'delivered' && s.status !== 'failed')) continue;
        const error = s.status === 'failed' ? `${s.errors?.[0]?.code ?? ''} ${s.errors?.[0]?.title ?? 'Not delivered'}`.trim() : null;
        await withSystem((db) => db.query('UPDATE whatsapp_deliveries SET status = $2, error = $3 WHERE message_id = $1', [s.id, s.status, error]));
      }
    }
    return { data: { received: true } };
  },
  // All of Meta's traffic comes from a few addresses, with several status events per message.
  { auth: false, rateLimit: { limit: 6000, windowSec: 60 } },
);
