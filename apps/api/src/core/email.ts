/**
 * Transactional plan emails via Resend. Disabled/no-op until RESEND_API_KEY
 * and EMAIL_FROM are configured (verify the sending domain in Resend first,
 * e.g. EMAIL_FROM="Dayvune <hello@dayvune.com>").
 * Every send is claimed in email_events first (unique user+type+dedupe_key),
 * so verify/webhook races and timer overlaps cannot double-send. Disabled,
 * skipped (no recipient) and failed events can be reclaimed on a later retry
 * once email is configured / an address exists.
 */
import { BILLING_PLANS, type BillingPlanId } from '@lp/shared';
import { config, emailConfigured } from './config';
import { withSystem } from './db';

export type PlanEmailType =
  | 'payment_completed'
  | 'renewal_completed'
  | 'renewal_reminder_7d'
  | 'renewal_reminder_1d'
  | 'plan_expired';

export interface PlanEmailInput {
  userId: string;
  type: PlanEmailType;
  /** Order id for payment emails; expiry date (YYYY-MM-DD) for reminders. */
  dedupeKey: string;
  plan: BillingPlanId;
  amountPaise?: number | null;
  paymentId?: string | null;
  periodEnd?: string | Date | null;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
// Single-pass escape avoids double-escaping alerts and keeps output identical.
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ESCAPES[c]!);

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`;
const fmtDate = (d: string | Date) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(
    new Date(d),
  );

export function buildPlanEmail(input: Omit<PlanEmailInput, 'userId' | 'dedupeKey'>): {
  subject: string;
  html: string;
  text: string;
} {
  const planName = BILLING_PLANS[input.plan].name;
  const manageUrl = `${config.email.appBaseUrl}/settings`;
  const expiry = input.periodEnd ? fmtDate(input.periodEnd) : null;
  const amount = input.amountPaise ? rupees(input.amountPaise) : null;

  const copy: Record<PlanEmailType, { subject: string; heading: string; body: string }> = {
    payment_completed: {
      subject: `Your Dayvune ${planName} plan is active`,
      heading: 'Payment completed 🎉',
      body: `Your Dayvune ${planName} plan${amount ? ` (${amount}/year)` : ''} is now active${expiry ? ` until ${expiry}` : ''}.`,
    },
    renewal_completed: {
      subject: `Your Dayvune ${planName} plan has been renewed`,
      heading: 'Renewal completed 🎉',
      body: `Thanks for renewing Dayvune ${planName}${amount ? ` (${amount}/year)` : ''}. Your plan is now active${expiry ? ` until ${expiry}` : ''}.`,
    },
    renewal_reminder_7d: {
      subject: `Your Dayvune ${planName} plan renews in 7 days`,
      heading: 'Your plan expires in 7 days',
      body: `Your Dayvune ${planName} plan${expiry ? ` expires on ${expiry}` : ' expires soon'}. Renew in Settings to keep your paid features without a break. There is no auto-debit — renewing is always your choice.`,
    },
    renewal_reminder_1d: {
      subject: `Your Dayvune ${planName} plan expires tomorrow`,
      heading: 'Your plan expires tomorrow',
      body: `Your Dayvune ${planName} plan${expiry ? ` expires on ${expiry}` : ' expires tomorrow'}. Renew in Settings to keep your paid features. There is no auto-debit.`,
    },
    plan_expired: {
      subject: `Your Dayvune ${planName} plan has expired`,
      heading: 'Your plan has expired',
      body: `Your Dayvune ${planName} plan${expiry ? ` expired on ${expiry}` : ' has expired'}. Your planner data is safe on the Free plan — renew anytime in Settings to restore paid features.`,
    },
  };
  const c = copy[input.type];
  const details = [
    `Plan: ${planName}`,
    amount ? `Amount: ${amount}` : null,
    input.paymentId ? `Payment ID: ${input.paymentId}` : null,
    expiry ? `Active until: ${expiry}` : null,
  ].filter(Boolean) as string[];
  const footer = [
    `Manage your plan: ${manageUrl}`,
    `Questions? Email ${config.email.supportEmail}.`,
    'Refunds: full refund within 7 days of payment — email us from your account email with your payment ID.',
    'Dayvune — Your second life, planned day by day.',
  ];
  const text = [c.heading, '', c.body, '', ...details, '', ...footer].join('\n');
  const html = [
    `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#1d2944;max-width:560px;margin:0 auto;padding:24px">`,
    `<h1 style="font-size:22px;margin:0 0 12px">${esc(c.heading)}</h1>`,
    `<p style="font-size:15px;line-height:1.6">${esc(c.body)}</p>`,
    `<div style="background:#eef6ff;border-radius:12px;padding:14px 16px;margin:16px 0">`,
    ...details.map((d) => `<p style="margin:4px 0;font-size:14px">${esc(d)}</p>`),
    `</div>`,
    `<p><a href="${esc(manageUrl)}" style="display:inline-block;background:#1d2944;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-size:14px">Manage your plan</a></p>`,
    ...footer.slice(1).map((f) => `<p style="font-size:13px;color:#5b6b8c;line-height:1.6">${esc(f)}</p>`),
    `</div>`,
  ].join('');
  return { subject: c.subject, html, text };
}

/** Which reminder (if any) an entitlement expiry falls into at `now`. */
export function reminderTypeForExpiry(periodEnd: Date, now = new Date()): PlanEmailType | null {
  const ms = periodEnd.getTime() - now.getTime();
  const day = 24 * 3600_000;
  if (ms <= 0 && ms > -day) return 'plan_expired';
  if (ms > 0 && ms <= day) return 'renewal_reminder_1d';
  if (ms > 6 * day && ms <= 7 * day) return 'renewal_reminder_7d';
  return null;
}

type Claim =
  | { kind: 'claimed'; eventId: string; recipient: string; subject: string; html: string; text: string }
  | { kind: 'done'; status: string };

async function claimEmail(input: PlanEmailInput): Promise<Claim> {
  const mail = buildPlanEmail(input);
  return withSystem(async (db) => {
    const user = await db.one<{ email: string | null }>('SELECT email FROM users WHERE id = $1', [input.userId]);
    const recipient = user?.email?.trim() || null;
    const initialStatus = !recipient ? 'skipped' : emailConfigured() ? 'pending' : 'disabled';
    const inserted = await db.one<{ id: string }>(
      `INSERT INTO email_events (user_id, type, dedupe_key, recipient, status, provider, subject, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (user_id, type, dedupe_key) DO NOTHING RETURNING id`,
      [
        input.userId,
        input.type,
        input.dedupeKey,
        recipient,
        initialStatus,
        emailConfigured() ? 'resend' : null,
        mail.subject,
        JSON.stringify({ plan: input.plan, amountPaise: input.amountPaise ?? null, paymentId: input.paymentId ?? null, periodEnd: input.periodEnd ? new Date(input.periodEnd).toISOString() : null }),
      ],
    );
    if (inserted) {
      return initialStatus === 'pending'
        ? { kind: 'claimed' as const, eventId: inserted.id, recipient: recipient!, ...mail }
        : { kind: 'done' as const, status: initialStatus };
    }
    // Already recorded. Reclaim only retryable states when we can now send.
    if (!recipient || !emailConfigured()) return { kind: 'done', status: 'already-recorded' };
    const reclaimed = await db.one<{ id: string }>(
      `UPDATE email_events
          SET status = 'pending', recipient = $4, provider = 'resend', subject = $5, error = NULL
        WHERE user_id = $1 AND type = $2 AND dedupe_key = $3
          AND status IN ('disabled', 'skipped', 'failed')
        RETURNING id`,
      [input.userId, input.type, input.dedupeKey, recipient, mail.subject],
    );
    return reclaimed
      ? { kind: 'claimed' as const, eventId: reclaimed.id, recipient, ...mail }
      : { kind: 'done' as const, status: 'already-recorded' };
  });
}

/**
 * Send one plan email, deduped. Never throws: payment activation and timers
 * must not fail because email is down or unconfigured.
 */
export async function sendPlanEmail(input: PlanEmailInput): Promise<string> {
  try {
    const claim = await claimEmail(input);
    if (claim.kind === 'done') {
      if (claim.status === 'disabled') console.log(`Plan email ${input.type} skipped: email not configured`);
      if (claim.status === 'skipped') console.log(`Plan email ${input.type} skipped: user has no email`);
      return claim.status;
    }
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.email.resendApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: config.email.from,
          to: [claim.recipient],
          reply_to: config.email.supportEmail,
          subject: claim.subject,
          html: claim.html,
          text: claim.text,
        }),
      });
      const json = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
      if (!res.ok) throw new Error(json?.message ?? `Resend send failed (${res.status})`);
      await withSystem((db) =>
        db.query("UPDATE email_events SET status = 'sent', provider_id = $2, sent_at = now() WHERE id = $1", [
          claim.eventId,
          json?.id ?? null,
        ]),
      );
      return 'sent';
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await withSystem((db) =>
        db.query("UPDATE email_events SET status = 'failed', error = $2 WHERE id = $1", [
          claim.eventId,
          message.slice(0, 500),
        ]),
      ).catch(() => undefined);
      console.warn(`Plan email ${input.type} failed`, message);
      return 'failed';
    }
  } catch (err) {
    console.warn(`Plan email ${input.type} could not be recorded`, (err as Error).message);
    return 'failed';
  }
}

interface ExpiringRow {
  user_id: string;
  plan: BillingPlanId;
  period_end: Date;
  amount_paise: number | null;
  razorpay_payment_id: string | null;
}

/** Daily sweep: 7-day / 1-day renewal reminders and just-expired notices. */
export async function sendRenewalReminders(now = new Date()): Promise<number> {
  const rows = await withSystem((db) =>
    db.query<ExpiringRow>(
      `SELECT e.user_id, e.plan, e.period_end, o.amount_paise, o.razorpay_payment_id
         FROM user_entitlements e
         LEFT JOIN billing_orders o ON o.id = e.source_order_id
        WHERE e.plan <> 'free' AND e.period_end IS NOT NULL
          AND e.period_end > $1::timestamptz - interval '1 day'
          AND e.period_end <= $1::timestamptz + interval '7 days'`,
      [now],
    ),
  );
  let sent = 0;
  for (const row of rows) {
    const periodEnd = new Date(row.period_end);
    const type = reminderTypeForExpiry(periodEnd, now);
    if (!type) continue;
    const status = await sendPlanEmail({
      userId: row.user_id,
      type,
      dedupeKey: periodEnd.toISOString().slice(0, 10),
      plan: row.plan,
      amountPaise: row.amount_paise ?? BILLING_PLANS[row.plan].amountPaise,
      paymentId: row.razorpay_payment_id,
      periodEnd,
    });
    if (status === 'sent') sent += 1;
  }
  return sent;
}
