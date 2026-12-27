/**
 * Razorpay checkout for Dayvune plans (Founding ₹99 / Base ₹299 / AI Premium
 * ₹499 per year). Orders are created server-side so the amount can never be
 * tampered with; entitlement activates only after a verified checkout
 * signature or a verified webhook, and activation is idempotent so verify +
 * webhook racing each other is safe.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  BILLING_PLANS,
  CheckoutInput,
  FOUNDING_INTERNAL_LIMIT,
  VerifyPaymentInput,
  entitlementPeriod,
  isEntitlementActive,
  resolveCheckoutPlan,
  type BillingEntitlement,
  type BillingMe,
  type BillingPlanId,
  type CheckoutSession,
  type PaidPlanId,
} from '@lp/shared';
import { route } from '../core/http';
import { config, razorpayConfigured } from '../core/config';
import { badRequest, notFound, unavailable } from '../core/errors';
import { withSystem, type Db } from '../core/db';
import { getAiUsageSummary } from '../core/aiUsage';
import { sendPlanEmail, type PlanEmailInput } from '../core/email';

// ---------- signature helpers (exported for tests) ----------

function hmacHex(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

function safeEqualHex(expected: string, actual: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(actual.trim().toLowerCase());
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Razorpay checkout signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export function verifyCheckoutSignature(
  keySecret: string,
  razorpayOrderId: string,
  razorpayPaymentId: string,
  signature: string,
): boolean {
  return safeEqualHex(hmacHex(keySecret, `${razorpayOrderId}|${razorpayPaymentId}`), signature);
}

/** Razorpay webhook signature: HMAC_SHA256(raw request body, webhook secret). */
export function verifyWebhookSignature(webhookSecret: string, rawBody: string, signature: string): boolean {
  return safeEqualHex(hmacHex(webhookSecret, rawBody), signature);
}

export interface WebhookPayment {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  amountPaise: number | null;
}

/** Extract the payment from payment.captured / order.paid webhook payloads. */
export function parseWebhookPayment(event: unknown): WebhookPayment | null {
  const e = event as {
    event?: string;
    payload?: {
      payment?: { entity?: { id?: string; order_id?: string; amount?: number; status?: string } };
      order?: { entity?: { id?: string; amount_paid?: number; amount?: number } };
    };
  };
  if (e?.event !== 'payment.captured' && e?.event !== 'order.paid') return null;
  const payment = e.payload?.payment?.entity;
  const order = e.payload?.order?.entity;
  const razorpayOrderId = payment?.order_id ?? order?.id;
  const razorpayPaymentId = payment?.id;
  if (!razorpayOrderId || !razorpayPaymentId) return null;
  return {
    razorpayOrderId,
    razorpayPaymentId,
    amountPaise: payment?.amount ?? order?.amount_paid ?? order?.amount ?? null,
  };
}

// ---------- entitlement helpers ----------

interface EntitlementRow {
  plan: BillingPlanId;
  status: 'active' | 'expired' | 'cancelled';
  period_start: Date | null;
  period_end: Date | null;
  founding: boolean;
}

const FREE_ENTITLEMENT: BillingEntitlement = {
  plan: 'free',
  status: 'active',
  periodStart: null,
  periodEnd: null,
  founding: false,
  active: true,
};

function toEntitlement(row: EntitlementRow | undefined): BillingEntitlement {
  if (!row) return FREE_ENTITLEMENT;
  const periodEnd = row.period_end ? new Date(row.period_end).toISOString() : null;
  return {
    plan: row.plan,
    status: row.status,
    periodStart: row.period_start ? new Date(row.period_start).toISOString() : null,
    periodEnd,
    founding: row.founding,
    active: isEntitlementActive({ plan: row.plan, status: row.status, periodEnd }),
  };
}

export async function getEntitlement(db: Db, userId: string): Promise<BillingEntitlement> {
  const row = await db.one<EntitlementRow>(
    'SELECT plan, status, period_start, period_end, founding FROM user_entitlements WHERE user_id = $1',
    [userId],
  );
  return toEntitlement(row);
}

/**
 * Paid founding purchases across all users, plus founding orders created in
 * the last 30 minutes as reservations — so concurrent checkouts cannot
 * oversell the internal 500 founding slots before payments land.
 * Must run in system context (cross-user count).
 */
async function foundingSlotsUsed(db: Db): Promise<number> {
  const row = await db.one<{ n: number }>(
    `SELECT count(*)::int AS n FROM billing_orders
      WHERE founding AND (status = 'paid' OR (status = 'created' AND created_at > now() - interval '30 minutes'))`,
  );
  return row?.n ?? 0;
}

async function alreadyFounding(db: Db, userId: string): Promise<boolean> {
  const row = await db.one<{ founding: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM user_entitlements WHERE user_id = $1 AND founding
       UNION ALL
       SELECT 1 FROM billing_orders WHERE user_id = $1 AND founding AND status = 'paid'
     ) AS founding`,
    [userId],
  );
  return row?.founding ?? false;
}

/**
 * Mark an order paid and activate/extend the entitlement for one year.
 * Idempotent: a second call for the same order (verify after webhook, webhook
 * retries, …) returns the existing entitlement without extending again.
 * Runs in system context; callers must have verified the payment signature
 * and that the order belongs to the expected user (for /verify).
 */
async function activateOrder(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  amountPaise: number | null,
): Promise<{ entitlement: BillingEntitlement; userId: string; email?: PlanEmailInput } | null> {
  return withSystem(async (db) => {
    const order = await db.one<{
      id: string;
      user_id: string;
      plan: PaidPlanId;
      amount_paise: number;
      status: string;
      founding: boolean;
      razorpay_payment_id: string | null;
    }>('SELECT * FROM billing_orders WHERE razorpay_order_id = $1 FOR UPDATE', [razorpayOrderId]);
    if (!order) return null;
    if (amountPaise !== null && amountPaise !== order.amount_paise) {
      throw badRequest('Payment amount does not match the order');
    }
    if (order.status === 'paid') {
      return { entitlement: await getEntitlement(db, order.user_id), userId: order.user_id };
    }
    await db.query(
      `UPDATE billing_orders
          SET status = 'paid', razorpay_payment_id = $2, paid_at = now()
        WHERE id = $1`,
      [order.id, razorpayPaymentId],
    );
    const existing = await db.one<EntitlementRow>(
      'SELECT plan, status, period_start, period_end, founding FROM user_entitlements WHERE user_id = $1 FOR UPDATE',
      [order.user_id],
    );
    const now = new Date();
    const { periodStart, periodEnd } = entitlementPeriod(now, {
      periodStart: existing?.period_start ? new Date(existing.period_start) : null,
      periodEnd: existing?.period_end ? new Date(existing.period_end) : null,
    });
    const founding = order.founding || (existing?.founding ?? false);
    const wasActive = Boolean(existing?.period_end && new Date(existing.period_end) > now);
    await db.query(
      `INSERT INTO user_entitlements (user_id, plan, status, period_start, period_end, founding, source_order_id)
       VALUES ($1, $2, 'active', $3, $4, $5, $6)
       ON CONFLICT (user_id) DO UPDATE SET
         plan = EXCLUDED.plan, status = 'active',
         period_start = EXCLUDED.period_start, period_end = EXCLUDED.period_end,
         founding = EXCLUDED.founding, source_order_id = EXCLUDED.source_order_id`,
      [order.user_id, order.plan, periodStart, periodEnd, founding, order.id],
    );
    const entitlement = await getEntitlement(db, order.user_id);
    return {
      entitlement,
      userId: order.user_id,
      email: {
        userId: order.user_id,
        type: wasActive ? 'renewal_completed' : 'payment_completed',
        dedupeKey: order.id,
        plan: order.plan,
        amountPaise: order.amount_paise,
        paymentId: razorpayPaymentId,
        periodEnd: entitlement.periodEnd,
      },
    };
  });
}

// ---------- routes ----------

route('billingMe', ['GET'], 'billing/me', async (ctx) => {
  const entitlement = await ctx.db((db) => getEntitlement(db, ctx.user.id));
  const foundingAvailable =
    !entitlement.founding &&
    (await withSystem(async (db) => (await foundingSlotsUsed(db)) < FOUNDING_INTERNAL_LIMIT));
  const data: BillingMe = {
    entitlement,
    checkoutConfigured: razorpayConfigured(),
    foundingAvailable,
  };
  return { data };
});

route('billingAiUsage', ['GET'], 'billing/ai-usage', async (ctx) => {
  return { data: await getAiUsageSummary(ctx.user.id) };
});

route(
  'billingCheckout',
  ['POST'],
  'billing/checkout',
  async (ctx) => {
    if (!razorpayConfigured()) {
      throw unavailable('Payments are not configured yet. Please try again later.');
    }
    const input = await ctx.body(CheckoutInput);

    // Reserve the order (and a founding slot, if applicable) under an advisory
    // lock so concurrent founding checkouts serialise on the cap check.
    const reserved = await withSystem(async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('dayvune-founding-checkout'))");
      const [used, mine] = [await foundingSlotsUsed(db), await alreadyFounding(db, ctx.user.id)];
      const resolved = resolveCheckoutPlan(input.plan, { paidFoundingCount: used, alreadyFounding: mine });
      const row = await db.one<{ id: string }>(
        `INSERT INTO billing_orders (user_id, plan, amount_paise, founding)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [ctx.user.id, resolved.plan, resolved.amountPaise, resolved.founding],
      );
      const user = await db.one<{ email: string | null; display_name: string }>(
        'SELECT email, display_name FROM users WHERE id = $1',
        [ctx.user.id],
      );
      return { orderId: row!.id, resolved, email: user?.email ?? null, name: user?.display_name ?? ctx.user.displayName };
    });

    // Create the Razorpay order (amount in paise, server-side only).
    let razorpayOrderId: string;
    try {
      const auth = Buffer.from(`${config.razorpay.keyId}:${config.razorpay.keySecret}`).toString('base64');
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: reserved.resolved.amountPaise,
          currency: 'INR',
          receipt: `dv_${reserved.orderId.replace(/-/g, '').slice(0, 32)}`,
          notes: { user_id: ctx.user.id, plan: reserved.resolved.plan, order_id: reserved.orderId },
        }),
      });
      const json = (await res.json().catch(() => null)) as { id?: string } | null;
      if (!res.ok || !json?.id) throw new Error(`Razorpay order create failed (${res.status})`);
      razorpayOrderId = json.id;
    } catch (err) {
      await withSystem((db) =>
        db.query("UPDATE billing_orders SET status = 'failed' WHERE id = $1", [reserved.orderId]),
      ).catch(() => undefined);
      ctx.log.error('Razorpay order creation failed', err);
      throw unavailable('Could not start checkout. Please try again in a moment.');
    }

    await withSystem((db) =>
      db.query('UPDATE billing_orders SET razorpay_order_id = $2 WHERE id = $1', [reserved.orderId, razorpayOrderId]),
    );

    const data: CheckoutSession = {
      keyId: config.razorpay.keyId!,
      razorpayOrderId,
      amountPaise: reserved.resolved.amountPaise,
      currency: 'INR',
      plan: reserved.resolved.plan,
      foundingFallback: reserved.resolved.foundingFallback,
      name: 'Dayvune',
      description: `${BILLING_PLANS[reserved.resolved.plan].name} plan — 1 year`,
      prefill: { name: reserved.name, email: reserved.email },
    };
    return { data };
  },
  { rateLimit: { limit: 20, windowSec: 60 } },
);

route(
  'billingVerify',
  ['POST'],
  'billing/verify',
  async (ctx) => {
    if (!razorpayConfigured()) {
      throw unavailable('Payments are not configured yet. Please try again later.');
    }
    const input = await ctx.body(VerifyPaymentInput);
    const ok = verifyCheckoutSignature(
      config.razorpay.keySecret!,
      input.razorpayOrderId,
      input.razorpayPaymentId,
      input.razorpaySignature,
    );
    if (!ok) throw badRequest('Payment verification failed');
    // The order must belong to the signed-in user.
    const owned = await ctx.db((db) =>
      db.one<{ id: string }>('SELECT id FROM billing_orders WHERE razorpay_order_id = $1 AND user_id = $2', [
        input.razorpayOrderId,
        ctx.user.id,
      ]),
    );
    if (!owned) throw notFound('Order');
    const result = await activateOrder(input.razorpayOrderId, input.razorpayPaymentId, null);
    if (!result) throw notFound('Order');
    if (result.email) await sendPlanEmail(result.email);
    return { data: { entitlement: result.entitlement } };
  },
  { rateLimit: { limit: 30, windowSec: 60 } },
);

/**
 * Razorpay webhook. Configure in the Razorpay dashboard as
 * POST {API_BASE}/billing/webhook with events payment.captured + order.paid.
 * The raw body is HMAC-verified before any parsing is trusted.
 */
route(
  'billingWebhook',
  ['POST'],
  'billing/webhook',
  async (ctx) => {
    if (!config.razorpay.webhookSecret) {
      throw unavailable('Webhook is not configured');
    }
    const rawBody = await ctx.req.text();
    const signature = ctx.req.headers.get('x-razorpay-signature') ?? '';
    if (!verifyWebhookSignature(config.razorpay.webhookSecret, rawBody, signature)) {
      throw badRequest('Invalid webhook signature');
    }
    let event: unknown;
    try {
      event = JSON.parse(rawBody);
    } catch {
      throw badRequest('Webhook body must be valid JSON');
    }
    const payment = parseWebhookPayment(event);
    if (!payment) return { data: { received: true, ignored: true } };
    const result = await activateOrder(payment.razorpayOrderId, payment.razorpayPaymentId, payment.amountPaise);
    if (result?.email) await sendPlanEmail(result.email);
    // Unknown order: acknowledge so Razorpay stops retrying; nothing to activate.
    return { data: { received: true, activated: Boolean(result) } };
  },
  { auth: false, rateLimit: { limit: 120, windowSec: 60 } },
);
