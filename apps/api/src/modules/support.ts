/**
 * Help & support. Users talk to the team in private threads (RLS-scoped like everything else).
 * The team is an allow-list of sign-in ids (SUPPORT_OPERATOR_IDS): only those accounts reach the
 * /support/team routes, which are the one place that reads other people's rows on request.
 */
import { z } from 'zod';
import {
  SUPPORT_EMAIL,
  SUPPORT_STATUSES,
  SupportMessageInput,
  SupportRequestInput,
  isPaymentTopic,
  type SupportMessage,
  type SupportOrder,
  type SupportRequest,
  type SupportThread,
  type TeamSupportRequest,
  type TeamSupportThread,
} from '@lp/shared';
import { route, uuidParam, type Ctx } from '../core/http';
import { camel, camelAll, withSystem, type Db } from '../core/db';
import { config, isSupportOperator, supportConfigured } from '../core/config';
import { conflict, forbidden, notFound, unavailable } from '../core/errors';

const MAX_WAITING = 10;
const COLS = 'r.id, r.ref, r.topic, r.subject, r.status, r.unread, r.last_message_at, r.created_at';
const WRITE_LIMIT = { rateLimit: { limit: 30, windowSec: 3600 } };

const messagesOf = async (db: Db, requestId: string) =>
  camelAll<SupportMessage>(await db.query('SELECT id, sender, body, created_at FROM support_messages WHERE request_id = $1 ORDER BY created_at, id', [requestId]));

/** Someone must be there to read it: never accept a message into the void. */
function requireConfigured() {
  if (!supportConfigured()) throw unavailable(`In-app support isn't available yet. Please email ${SUPPORT_EMAIL}.`);
}

/** Tell every team member, and leave a content-free trace that an Azure Monitor alert can watch. */
async function notifyTeam(ctx: Ctx, r: { id: string; ref: number; subject: string }, isNew: boolean) {
  await withSystem((db) =>
    db.query(
      `INSERT INTO notifications (user_id, kind, title, body, scheduled_for, link)
       SELECT id, 'system', $2, $3, now(), $4 FROM users WHERE lower(external_id) = ANY($1)`,
      [config.support.operatorIds, `${isNew ? 'New support request' : 'New message on support request'} #${r.ref}`, r.subject, `/support/team/${r.id}`],
    ),
  );
  ctx.log.log(`support.waiting ref=${r.ref} new=${isNew}`);
}

// ---------- the user's side ----------

route('supportList', ['GET'], 'support/requests', async (ctx) => ({
  data: await ctx.db(async (db) => camelAll<SupportRequest>(await db.query(`SELECT ${COLS} FROM support_requests r ORDER BY r.last_message_at DESC LIMIT 100`))),
}));

route(
  'supportCreate',
  ['POST'],
  'support/requests',
  async (ctx) => {
    requireConfigured();
    const input = await ctx.body(SupportRequestInput);
    const data = await ctx.db(async (db): Promise<SupportThread> => {
      const waiting = await db.one<{ n: number }>("SELECT count(*) AS n FROM support_requests WHERE status = 'waiting'");
      if (waiting!.n >= MAX_WAITING) throw conflict('You already have several requests waiting for a reply. Please add to one of those instead.');
      const r = camel<SupportRequest>(
        (await db.one(`INSERT INTO support_requests AS r (user_id, topic, subject) VALUES ($1, $2, $3) RETURNING ${COLS}`, [ctx.user.id, input.topic, input.subject]))!,
      );
      await db.query("INSERT INTO support_messages (request_id, user_id, sender, body) VALUES ($1, $2, 'user', $3)", [r.id, ctx.user.id, input.message]);
      return { ...r, messages: await messagesOf(db, r.id) };
    });
    await notifyTeam(ctx, data, true).catch((e) => ctx.log.error('support.notify failed', e));
    return { status: 201, data };
  },
  { rateLimit: { limit: 10, windowSec: 3600 } },
);

route('supportGet', ['GET'], 'support/requests/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const data = await ctx.db(async (db): Promise<SupportThread> => {
    const r = await db.one(`SELECT ${COLS} FROM support_requests r WHERE r.id = $1`, [id]);
    if (!r) throw notFound('Support request');
    return { ...camel<SupportRequest>(r), messages: await messagesOf(db, id) };
  });
  return { data };
});

/** Opening the conversation clears its unread mark and its notifications. */
route('supportRead', ['POST'], 'support/requests/{id}/read', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.one('UPDATE support_requests SET unread = false WHERE id = $1 RETURNING id', [id]))) throw notFound('Support request');
    await db.query('UPDATE notifications SET read_at = now() WHERE link = $1 AND read_at IS NULL', [`/support/${id}`]);
  });
});

route(
  'supportMessage',
  ['POST'],
  'support/requests/{id}/messages',
  async (ctx) => {
    requireConfigured();
    const id = uuidParam(ctx);
    const { message } = await ctx.body(SupportMessageInput);
    const { data, wasWaiting } = await ctx.db(async (db) => {
      const before = await db.one<{ status: string }>('SELECT status FROM support_requests WHERE id = $1 FOR UPDATE', [id]);
      if (!before) throw notFound('Support request');
      await db.query("INSERT INTO support_messages (request_id, user_id, sender, body) VALUES ($1, $2, 'user', $3)", [id, ctx.user.id, message]);
      const r = await db.one(`UPDATE support_requests r SET status = 'waiting', unread = false, last_message_at = now() WHERE r.id = $1 RETURNING ${COLS}`, [id]);
      const thread: SupportThread = { ...camel<SupportRequest>(r!), messages: await messagesOf(db, id) };
      return { data: thread, wasWaiting: before.status === 'waiting' };
    });
    // Several messages in a row are one thing to answer: alert once.
    if (!wasWaiting) await notifyTeam(ctx, data, false).catch((e) => ctx.log.error('support.notify failed', e));
    return { status: 201, data };
  },
  WRITE_LIMIT,
);

route('supportClose', ['POST'], 'support/requests/{id}/close', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.one("UPDATE support_requests SET status = 'closed', unread = false WHERE id = $1 RETURNING id", [id]))) throw notFound('Support request');
  });
});

// ---------- the team's side ----------

function requireOperator(ctx: Ctx) {
  if (!isSupportOperator(ctx.user.externalId)) throw forbidden('Only the Dayvune support team can open this');
}

const TeamQuery = z.object({ status: z.enum(SUPPORT_STATUSES).default('waiting') });
const TEAM_COLS = `${COLS}, u.display_name AS user_name, u.email AS user_email`;

async function teamThread(db: Db, id: string): Promise<TeamSupportThread> {
  const row = await db.one(`SELECT ${TEAM_COLS}, r.user_id FROM support_requests r JOIN users u ON u.id = r.user_id WHERE r.id = $1`, [id]);
  if (!row) throw notFound('Support request');
  const { userId, ...r } = camel<TeamSupportRequest & { userId: string }>(row);
  // Orders are looked up only when the question is about a payment.
  const orders = isPaymentTopic(r.topic)
    ? camelAll<SupportOrder>(
        await db.query(
          `SELECT plan, amount_paise, status, razorpay_order_id, razorpay_payment_id, created_at, paid_at
           FROM billing_orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10`,
          [userId],
        ),
      )
    : [];
  return { ...r, messages: await messagesOf(db, id), orders };
}

route('supportTeamList', ['GET'], 'support/team/requests', async (ctx) => {
  requireOperator(ctx);
  const { status } = ctx.queryAs(TeamQuery);
  // Longest-waiting first; for the rest, most recent first.
  const data = await withSystem(async (db) =>
    camelAll<TeamSupportRequest>(
      await db.query(
        `SELECT ${TEAM_COLS} FROM support_requests r JOIN users u ON u.id = r.user_id
         WHERE r.status = $1 ORDER BY r.last_message_at ${status === 'waiting' ? 'ASC' : 'DESC'} LIMIT 200`,
        [status],
      ),
    ),
  );
  return { data };
});

route('supportTeamGet', ['GET'], 'support/team/requests/{id}', async (ctx) => {
  requireOperator(ctx);
  const id = uuidParam(ctx);
  const data = await withSystem(async (db) => {
    const thread = await teamThread(db, id);
    await db.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND link = $2 AND read_at IS NULL', [ctx.user.id, `/support/team/${id}`]);
    return thread;
  });
  return { data };
});

route(
  'supportTeamReply',
  ['POST'],
  'support/team/requests/{id}/messages',
  async (ctx) => {
    requireOperator(ctx);
    const id = uuidParam(ctx);
    const { message } = await ctx.body(SupportMessageInput);
    const data = await withSystem(async (db) => {
      const r = await db.one<{ user_id: string; subject: string }>(
        "UPDATE support_requests SET status = 'answered', unread = true, last_message_at = now() WHERE id = $1 RETURNING user_id, subject",
        [id],
      );
      if (!r) throw notFound('Support request');
      await db.query("INSERT INTO support_messages (request_id, user_id, sender, body) VALUES ($1, $2, 'team', $3)", [id, r.user_id, message]);
      await db.query(
        "INSERT INTO notifications (user_id, kind, title, body, scheduled_for, link) VALUES ($1, 'system', 'Dayvune support replied', $2, now(), $3)",
        [r.user_id, r.subject, `/support/${id}`],
      );
      return teamThread(db, id);
    });
    return { status: 201, data };
  },
  { rateLimit: { limit: 300, windowSec: 3600 } },
);

route('supportTeamClose', ['POST'], 'support/team/requests/{id}/close', async (ctx) => {
  requireOperator(ctx);
  const id = uuidParam(ctx);
  await withSystem(async (db) => {
    if (!(await db.one("UPDATE support_requests SET status = 'closed' WHERE id = $1 RETURNING id", [id]))) throw notFound('Support request');
  });
});
