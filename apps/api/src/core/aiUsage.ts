/**
 * Monthly per-user AI caps. A pending event is reserved before calling Azure
 * OpenAI (under a per-user advisory lock) so concurrent requests cannot all
 * pass the same pre-check; the event is then completed with token usage and
 * estimated cost, or marked failed/blocked.
 */
import {
  aiMonthBounds,
  aiRatesFor,
  estimateAiCostPaise,
  isAiLimitReached,
  isEntitlementActive,
  type AiFeature,
  type AiUsageSummary,
  type BillingPlanId,
} from '@lp/shared';
import { config } from './config';
import { countScans, getScanLimits } from './scanLimits';
import { redactForLog } from './aiGuardrails';
import { withSystem, withUser, type Db } from './db';

export type { AiFeature };

interface UsageRow {
  requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  estimated_cost_paise: number;
}

async function effectivePlan(db: Db, userId: string): Promise<BillingPlanId> {
  const row = await db.one<{ plan: BillingPlanId; status: string; period_end: Date | null }>(
    'SELECT plan, status, period_end FROM user_entitlements WHERE user_id = $1',
    [userId],
  );
  if (!row) return 'free';
  return isEntitlementActive({ plan: row.plan, status: row.status, periodEnd: row.period_end })
    ? row.plan
    : 'free';
}

async function usageRow(db: Db, userId: string, start: Date, end: Date): Promise<UsageRow> {
  const row = await db.one<UsageRow>(
    `SELECT
       count(*) FILTER (WHERE status IN ('pending', 'success', 'failure'))::int AS requests,
       coalesce(sum(prompt_tokens), 0)::int AS prompt_tokens,
       coalesce(sum(completion_tokens), 0)::int AS completion_tokens,
       coalesce(sum(total_tokens), 0)::int AS total_tokens,
       coalesce(sum(estimated_cost_paise), 0)::float8 AS estimated_cost_paise
     FROM ai_usage_events
     WHERE user_id = $1 AND created_at >= $2 AND created_at < $3`,
    [userId, start, end],
  );
  return row ?? { requests: 0, prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, estimated_cost_paise: 0 };
}

export async function getAiUsageSummary(userId: string, now = new Date()): Promise<AiUsageSummary> {
  const { start, end, resetAt } = aiMonthBounds(now);
  return withUser(userId, async (db) => {
    const plan = await effectivePlan(db, userId);
    const usage = await usageRow(db, userId, start, end);
    const eventRows = await db.query<{ id: string; feature: AiUsageSummary['events'][number]['feature']; status: AiUsageSummary['events'][number]['status']; created_at: Date }>(
      `SELECT id, feature, status, created_at FROM ai_usage_events
        WHERE user_id = $1 AND created_at >= $2 AND created_at < $3
        ORDER BY created_at DESC LIMIT 50`,
      [userId, start, end],
    );
    const limits = config.ai.limits[plan];
    const estimatedCostPaise = Number(usage.estimated_cost_paise) || 0;
    const limitReached = isAiLimitReached({ requests: usage.requests, estimatedCostPaise }, limits);
    const remainingRequests = Math.max(0, limits.monthlyRequests - usage.requests);
    const scansUsed = await countScans(db, userId, start, end);
    const scanLimit = (await getScanLimits(db))[plan];
    return {
      plan,
      monthStart: start.toISOString(),
      resetAt: resetAt.toISOString(),
      requests: usage.requests,
      promptTokens: usage.prompt_tokens,
      completionTokens: usage.completion_tokens,
      totalTokens: usage.total_tokens,
      estimatedCostPaise,
      estimatedCostRupees: estimatedCostPaise / 100,
      limits,
      remainingRequests,
      remainingCostPaise: Math.max(0, limits.monthlyCostPaise - estimatedCostPaise),
      limitReached,
      scans: { used: scansUsed, limit: scanLimit, left: limitReached ? 0 : Math.min(remainingRequests, Math.max(0, scanLimit - scansUsed)) },
      events: eventRows.map((e) => ({ id: e.id, feature: e.feature, status: e.status, createdAt: new Date(e.created_at).toISOString() })),
    };
  });
}

export interface AiReservation {
  eventId: string;
  plan: BillingPlanId;
}

/**
 * Reserve one AI request, or return null (and record a blocked event) when
 * the monthly request/cost cap is already reached. Database errors fail
 * closed for cost control, except callers still get their normal fallback.
 */
export async function reserveAiUsage(
  userId: string,
  feature: AiFeature,
  metadata: Record<string, unknown> = {},
): Promise<AiReservation | null> {
  const now = new Date();
  const { start, end } = aiMonthBounds(now);
  return withSystem(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('dayvune-ai:' || $1))", [userId]);
    const plan = await effectivePlan(db, userId);
    const usage = await usageRow(db, userId, start, end);
    const eventRows = await db.query<{ id: string; feature: AiUsageSummary['events'][number]['feature']; status: AiUsageSummary['events'][number]['status']; created_at: Date }>(
      `SELECT id, feature, status, created_at FROM ai_usage_events
        WHERE user_id = $1 AND created_at >= $2 AND created_at < $3
        ORDER BY created_at DESC LIMIT 50`,
      [userId, start, end],
    );
    const limits = config.ai.limits[plan];
    const scansFull =
      feature === 'receipt_scan' && (await countScans(db, userId, start, end)) >= (await getScanLimits(db))[plan];
    const reached = scansFull || isAiLimitReached(
      { requests: usage.requests, estimatedCostPaise: Number(usage.estimated_cost_paise) || 0 },
      limits,
    );
    const row = await db.one<{ id: string }>(
      `INSERT INTO ai_usage_events (user_id, feature, deployment, status, metadata)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [
        userId,
        feature,
        config.ai.deployment ?? null,
        reached ? 'blocked' : 'pending',
        JSON.stringify({ ...metadata, plan }),
      ],
    );
    return reached ? null : { eventId: row!.id, plan };
  });
}

export async function completeAiUsage(
  reservation: AiReservation,
  usage: { promptTokens?: number; completionTokens?: number; totalTokens?: number; model?: string } | undefined,
): Promise<void> {
  const promptTokens = Math.max(0, Math.round(usage?.promptTokens ?? 0));
  const completionTokens = Math.max(0, Math.round(usage?.completionTokens ?? 0));
  const totalTokens = Math.max(promptTokens + completionTokens, Math.round(usage?.totalTokens ?? 0));
  const rates = aiRatesFor(usage?.model ?? config.ai.deployment);
  const cost = estimateAiCostPaise(promptTokens, completionTokens, {
    input: config.ai.inputPaisePerMillion ?? rates.input,
    output: config.ai.outputPaisePerMillion ?? rates.output,
  });
  await withSystem((db) =>
    db.query(
      `UPDATE ai_usage_events
          SET status = 'success', model = coalesce($2, model), prompt_tokens = $3,
              completion_tokens = $4, total_tokens = $5, estimated_cost_paise = $6
        WHERE id = $1`,
      [reservation.eventId, usage?.model ?? null, promptTokens, completionTokens, totalTokens, cost],
    ),
  );
}

export async function failAiUsage(reservation: AiReservation, error: unknown): Promise<void> {
  // Provider errors can echo request content: store only a redacted summary.
  const message = redactForLog(error, 500);
  await withSystem((db) =>
    db.query(
      `UPDATE ai_usage_events
          SET status = 'failure', metadata = metadata || $2::jsonb
        WHERE id = $1`,
      [reservation.eventId, JSON.stringify({ error: message })],
    ),
  ).catch(() => undefined);
}
