/**
 * Admin view: reads accounts and sets the monthly scan limits. Open only to the sign-in ids in
 * ADMIN_USER_IDS, a separate list from the support team's. It reads accounts, plans, payments, AI totals and messages Dayvune sent. It must
 * never read planner content: tasks, events, journal, health, mood, money or photos.
 *
 * Routes start with "manage" because the Functions host reserves "admin".
 */
import {
  ADMIN_PAGE_SIZE,
  AI_NEAR_LIMIT,
  AdminUserSearch,
  DEFAULT_SCAN_LIMITS,
  ScanLimits,
  aiMonthBounds,
  type AdminIssue,
  type AdminOverview,
  type AdminScanLimits,
  type AdminUser,
  type AdminUserDetail,
  type AdminUserPage,
  type BillingPlanId,
  type SupportOrder,
} from '@lp/shared';
import { route, uuidParam, type Ctx } from '../core/http';
import { camel, camelAll, withSystem, type Db } from '../core/db';
import { config, isAdmin } from '../core/config';
import { consentSql } from '../core/consents';
import { forbidden, notFound } from '../core/errors';
import { getScanLimits } from '../core/scanLimits';

function requireAdmin(ctx: Ctx) {
  if (!isAdmin(ctx.user.externalId)) throw forbidden('Only Dayvune admins can open this');
}

// Same rule as isEntitlementActive() in @lp/shared.
const PAID = "(e.plan IS NOT NULL AND e.plan <> 'free')";
const ACTIVE = `(${PAID} AND e.status = 'active' AND e.period_end > now())`;
const WA_ON = `(w.linked_at IS NOT NULL AND w.enabled AND ${consentSql('u.id', 'whatsapp')})`;
const PEOPLE = 'FROM users u LEFT JOIN user_entitlements e ON e.user_id = u.id LEFT JOIN whatsapp_subscriptions w ON w.user_id = u.id';
const USER_COLS = `u.id, u.display_name, u.email, u.created_at, coalesce(e.plan, 'free') AS plan,
  (NOT ${PAID} OR ${ACTIVE}) IS TRUE AS plan_active, e.period_end,
  CASE WHEN w.linked_at IS NULL THEN 'none' WHEN ${WA_ON} THEN 'on' ELSE 'paused' END AS whatsapp`;

/** Problems worth acting on before the person has to ask. */
async function findIssues(db: Db): Promise<AdminIssue[]> {
  const people = 'u.id AS user_id, u.display_name AS user_name, u.email AS user_email';
  // A payment in the last year should mean a running plan (unless the plan was cancelled on purpose).
  const unpaid = await db.query(
    `SELECT DISTINCT ON (u.id) 'paid_not_active' AS kind, ${people}, o.paid_at AS at,
            'Paid ₹' || round(o.amount_paise / 100.0) || ' (' || coalesce(o.razorpay_payment_id, 'no payment id') || ') but has no active plan' AS detail
     FROM billing_orders o JOIN users u ON u.id = o.user_id LEFT JOIN user_entitlements e ON e.user_id = u.id
     WHERE o.status = 'paid' AND o.paid_at > now() - interval '1 year'
       AND ${ACTIVE} IS NOT TRUE AND e.status IS DISTINCT FROM 'cancelled'
     ORDER BY u.id, o.paid_at DESC LIMIT 100`,
  );
  const emails = await db.query(
    `SELECT 'email_failed' AS kind, ${people}, m.created_at AS at,
            replace(m.type, '_', ' ') || ' email failed' || coalesce(': ' || left(m.error, 200), '') AS detail
     FROM email_events m JOIN users u ON u.id = m.user_id
     WHERE m.status = 'failed' AND m.created_at > now() - interval '30 days' ORDER BY m.created_at DESC LIMIT 100`,
  );
  const whatsapp = await db.query(
    `SELECT DISTINCT ON (u.id) 'whatsapp_failed' AS kind, ${people}, d.updated_at AS at,
            'Good morning message failed' || coalesce(': ' || left(d.error, 200), '') AS detail
     FROM whatsapp_deliveries d JOIN users u ON u.id = d.user_id
     WHERE d.status = 'failed' AND d.updated_at > now() - interval '7 days'
     ORDER BY u.id, d.updated_at DESC LIMIT 100`,
  );
  const { start, end } = aiMonthBounds();
  const usage = await db.query<{ user_id: string; user_name: string; user_email: string | null; plan: BillingPlanId; requests: number; cost: number }>(
    `SELECT ${people}, CASE WHEN ${ACTIVE} THEN e.plan ELSE 'free' END AS plan, a.requests, a.cost
     FROM (SELECT user_id, count(*) FILTER (WHERE status <> 'blocked')::int AS requests, sum(estimated_cost_paise)::float8 AS cost
           FROM ai_usage_events WHERE created_at >= $1 AND created_at < $2 GROUP BY user_id) a
     JOIN users u ON u.id = a.user_id LEFT JOIN user_entitlements e ON e.user_id = u.id`,
    [start, end],
  );
  const ai = usage
    .map((x) => {
      const limits = config.ai.limits[x.plan];
      return { x, limits, share: Math.max(x.requests / limits.monthlyRequests, x.cost / limits.monthlyCostPaise) };
    })
    .filter((y) => y.share >= AI_NEAR_LIMIT)
    .sort((a, b) => b.share - a.share)
    .slice(0, 100)
    .map(({ x, limits, share }): AdminIssue => ({
      kind: 'ai_near_limit',
      userId: x.user_id,
      userName: x.user_name,
      userEmail: x.user_email,
      detail: `${share >= 1 ? 'Reached' : 'Near'} this month's AI limit: ${x.requests} of ${limits.monthlyRequests} requests, about ₹${(x.cost / 100).toFixed(2)} of ₹${limits.monthlyCostPaise / 100}`,
      at: null,
    }));
  return [...camelAll<AdminIssue>([...unpaid, ...emails, ...whatsapp]), ...ai];
}

route('manageOverview', ['GET'], 'manage/overview', async (ctx) => {
  requireAdmin(ctx);
  const data = await withSystem(async (db): Promise<AdminOverview> => {
    const { start, end } = aiMonthBounds();
    const p = (await db.one<Record<string, number>>(
      `SELECT count(*) AS total,
              count(*) FILTER (WHERE u.created_at > now() - interval '7 days') AS new7,
              count(*) FILTER (WHERE u.created_at > now() - interval '30 days') AS new30,
              count(*) FILTER (WHERE ${ACTIVE}) AS paying,
              count(*) FILTER (WHERE ${ACTIVE} AND e.plan = 'founding') AS founding,
              count(*) FILTER (WHERE ${ACTIVE} AND e.plan = 'base') AS base,
              count(*) FILTER (WHERE ${ACTIVE} AND e.plan = 'ai_premium') AS ai_premium,
              count(*) FILTER (WHERE ${PAID} AND ${ACTIVE} IS NOT TRUE) AS expired,
              count(*) FILTER (WHERE ${ACTIVE} AND e.period_end <= now() + interval '7 days') AS in7,
              count(*) FILTER (WHERE ${ACTIVE} AND e.period_end <= now() + interval '30 days') AS in30,
              count(*) FILTER (WHERE ${WA_ON}) AS wa_on,
              count(*) FILTER (WHERE w.linked_at IS NOT NULL AND NOT ${WA_ON}) AS wa_paused
       ${PEOPLE}`,
    ))!;
    const revenue = (await db.one<{ this_month: number; last_month: number }>(
      `WITH m AS (SELECT date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AS s)
       SELECT coalesce(sum(amount_paise) FILTER (WHERE paid_at >= m.s AT TIME ZONE 'Asia/Kolkata'), 0) AS this_month,
              coalesce(sum(amount_paise) FILTER (WHERE paid_at < m.s AT TIME ZONE 'Asia/Kolkata'), 0) AS last_month
       FROM m LEFT JOIN billing_orders o ON o.status = 'paid' AND o.paid_at >= (m.s - interval '1 month') AT TIME ZONE 'Asia/Kolkata'`,
    ))!;
    const ai = (await db.one<{ requests: number; cost: number }>(
      `SELECT count(*) FILTER (WHERE status <> 'blocked') AS requests, coalesce(sum(estimated_cost_paise), 0)::float8 AS cost
       FROM ai_usage_events WHERE created_at >= $1 AND created_at < $2`,
      [start, end],
    ))!;
    const support = (await db.one<{ waiting: number; oldest: Date | null }>(
      "SELECT count(*) AS waiting, min(last_message_at) AS oldest FROM support_requests WHERE status = 'waiting'",
    ))!;
    return {
      users: { total: p.total!, new7: p.new7!, new30: p.new30! },
      paying: { total: p.paying!, byPlan: { founding: p.founding!, base: p.base!, ai_premium: p.ai_premium! } },
      expired: p.expired!,
      expiring: { in7: p.in7!, in30: p.in30! },
      revenue: { thisMonth: revenue.this_month, lastMonth: revenue.last_month },
      whatsapp: { on: p.wa_on!, paused: p.wa_paused! },
      ai: { requests: ai.requests, costPaise: ai.cost },
      support: { waiting: support.waiting, oldestWaitingAt: support.oldest?.toISOString() ?? null },
      attention: (await findIssues(db)).length,
    };
  });
  return { data };
});

async function scanLimits(db: Db): Promise<AdminScanLimits> {
  const row = await db.one<{ updated_at: Date; by: string | null }>(
    `SELECT s.updated_at, coalesce(u.email, u.display_name) AS by
     FROM app_settings s LEFT JOIN users u ON u.id = s.updated_by WHERE s.key = 'scan_limits'`,
  );
  return { limits: await getScanLimits(db), defaults: DEFAULT_SCAN_LIMITS, updatedAt: row?.updated_at.toISOString() ?? null, updatedBy: row?.by ?? null };
}

route('manageScanLimits', ['GET'], 'manage/scan-limits', async (ctx) => {
  requireAdmin(ctx);
  return { data: await withSystem(scanLimits) };
});

route('manageScanLimitsSet', ['PUT'], 'manage/scan-limits', async (ctx) => {
  requireAdmin(ctx);
  const input = await ctx.body(ScanLimits);
  const data = await withSystem(async (db) => {
    await db.query(
      `INSERT INTO app_settings (key, value, updated_by) VALUES ('scan_limits', $1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [JSON.stringify(input), ctx.user.id],
    );
    return scanLimits(db);
  });
  return { data };
});

route('manageAttention', ['GET'], 'manage/attention', async (ctx) => {
  requireAdmin(ctx);
  return { data: await withSystem(findIssues) };
});

/** POST, so that names and emails being searched for never end up in URLs or request logs. */
route('manageUsers', ['POST'], 'manage/users/search', async (ctx) => {
  requireAdmin(ctx);
  const s = await ctx.body(AdminUserSearch);
  const where: string[] = [];
  const params: unknown[] = [];
  if (s.q) {
    params.push(s.q);
    const q = `$${params.length}`;
    where.push(`(position(lower(${q}) in lower(u.display_name)) > 0 OR position(lower(${q}) in lower(coalesce(u.email, ''))) > 0
      OR EXISTS (SELECT 1 FROM billing_orders o WHERE o.user_id = u.id AND (o.razorpay_payment_id = ${q} OR o.razorpay_order_id = ${q})))`);
  }
  if (s.plan === 'paying') where.push(ACTIVE);
  else if (s.plan === 'free') where.push(`NOT ${PAID}`);
  else if (s.plan === 'expired') where.push(`${PAID} AND ${ACTIVE} IS NOT TRUE`);
  else if (s.plan !== 'all') {
    params.push(s.plan);
    where.push(`${ACTIVE} AND e.plan = $${params.length}`);
  }
  if (s.whatsapp === 'on') where.push(WA_ON);
  if (s.whatsapp === 'off') where.push(`${WA_ON} IS NOT TRUE`);
  if (s.expiringDays) {
    params.push(s.expiringDays);
    where.push(`${ACTIVE} AND e.period_end <= now() + $${params.length}::int * interval '1 day'`);
  }
  const w = where.length ? `WHERE ${where.map((c) => `(${c})`).join(' AND ')}` : '';
  const order = s.sort === 'expiry' ? 'e.period_end ASC NULLS LAST, u.id' : 'u.created_at DESC, u.id';
  const data = await withSystem(
    async (db): Promise<AdminUserPage> => ({
      total: (await db.one<{ n: number }>(`SELECT count(*) AS n ${PEOPLE} ${w}`, params))!.n,
      users: camelAll<AdminUser>(
        await db.query(`SELECT ${USER_COLS} ${PEOPLE} ${w} ORDER BY ${order} LIMIT ${ADMIN_PAGE_SIZE} OFFSET ${(s.page - 1) * ADMIN_PAGE_SIZE}`, params),
      ),
      page: s.page,
      pageSize: ADMIN_PAGE_SIZE,
    }),
  );
  return { data };
});

route('manageUser', ['GET'], 'manage/users/{id}', async (ctx) => {
  requireAdmin(ctx);
  const id = uuidParam(ctx);
  const data = await withSystem(async (db): Promise<AdminUserDetail> => {
    const row = await db.one(`SELECT ${USER_COLS}, u.timezone, e.period_start, coalesce(e.founding, false) AS founding ${PEOPLE} WHERE u.id = $1`, [id]);
    if (!row) throw notFound('User');
    const user = camel<AdminUser & Pick<AdminUserDetail, 'timezone' | 'periodStart' | 'founding'>>(row);
    // The page refreshes itself, so one visit is one line in the log.
    await db.query(
      `INSERT INTO admin_audit (admin_id, target_user_id, action)
       SELECT $1, $2, 'view_user' WHERE NOT EXISTS (
         SELECT 1 FROM admin_audit WHERE admin_id = $1 AND target_user_id = $2 AND created_at > now() - interval '10 minutes')`,
      [ctx.user.id, id],
    );
    const { start, end } = aiMonthBounds();
    const ai = (await db.one<{ requests: number; cost: number }>(
      `SELECT count(*) FILTER (WHERE status <> 'blocked') AS requests, coalesce(sum(estimated_cost_paise), 0)::float8 AS cost
       FROM ai_usage_events WHERE user_id = $1 AND created_at >= $2 AND created_at < $3`,
      [id, start, end],
    ))!;
    const wa = await db.one<{ phone_hint: string | null; send_at: string }>(
      `SELECT CASE WHEN phone IS NOT NULL THEN '•••• ' || right(phone, 4) END AS phone_hint, to_char(send_at, 'HH24:MI') AS send_at
       FROM whatsapp_subscriptions WHERE user_id = $1 AND linked_at IS NOT NULL`,
      [id],
    );
    return {
      ...user,
      orders: camelAll<SupportOrder>(
        await db.query(
          `SELECT plan, amount_paise, status, razorpay_order_id, razorpay_payment_id, created_at, paid_at
           FROM billing_orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`,
          [id],
        ),
      ),
      emails: camelAll(await db.query('SELECT id, type, status, error, created_at FROM email_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20', [id])),
      ai: { requests: ai.requests, costPaise: ai.cost, limits: config.ai.limits[user.planActive ? user.plan : 'free'] },
      whatsappDetail: {
        phoneHint: wa?.phone_hint ?? null,
        sendAt: wa?.send_at ?? null,
        deliveries: camelAll(await db.query('SELECT send_date AS date, status, error FROM whatsapp_deliveries WHERE user_id = $1 ORDER BY send_date DESC LIMIT 7', [id])),
      },
      support: camelAll(await db.query('SELECT id, ref, topic, status, last_message_at FROM support_requests WHERE user_id = $1 ORDER BY last_message_at DESC LIMIT 20', [id])),
      views: camelAll(
        await db.query(
          `SELECT coalesce(a.email, a.display_name, 'Deleted admin') AS by, v.created_at AS at
           FROM admin_audit v LEFT JOIN users a ON a.id = v.admin_id WHERE v.target_user_id = $1 ORDER BY v.created_at DESC LIMIT 10`,
          [id],
        ),
      ),
    };
  });
  return { data };
});
