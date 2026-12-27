import type { BillingPlanId } from './billing';

export type AiFeature = 'assistant' | 'plan_my_day' | 'food_estimate' | 'diary_summary' | 'tiny_step';

export interface AiPlanLimits {
  monthlyRequests: number;
  /** Estimated monthly Azure OpenAI cost cap, in paise. */
  monthlyCostPaise: number;
}

/** Defaults; the API can override every value with environment variables. */
export const AI_PLAN_LIMITS: Record<BillingPlanId, AiPlanLimits> = {
  free: { monthlyRequests: 20, monthlyCostPaise: 500 },
  founding: { monthlyRequests: 100, monthlyCostPaise: 2500 },
  base: { monthlyRequests: 100, monthlyCostPaise: 2500 },
  ai_premium: { monthlyRequests: 1000, monthlyCostPaise: 15000 },
};

/**
 * Approximate gpt-4.1-mini list-price conversion at ₹90/US$:
 * input US$0.40/1M tokens = ₹36 = 3,600 paise; output US$1.60/1M = ₹144
 * = 14,400 paise. These are estimates for caps/reporting, not invoices.
 */
export const AI_DEFAULT_INPUT_PAISE_PER_MILLION = 3600;
export const AI_DEFAULT_OUTPUT_PAISE_PER_MILLION = 14400;

export function estimateAiCostPaise(
  promptTokens: number,
  completionTokens: number,
  inputPaisePerMillion = AI_DEFAULT_INPUT_PAISE_PER_MILLION,
  outputPaisePerMillion = AI_DEFAULT_OUTPUT_PAISE_PER_MILLION,
): number {
  const safe = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
  return (
    (safe(promptTokens) * safe(inputPaisePerMillion) +
      safe(completionTokens) * safe(outputPaisePerMillion)) /
    1_000_000
  );
}

export function aiMonthBounds(now = new Date()): { start: Date; end: Date; resetAt: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { start, end, resetAt: end };
}

export function isAiLimitReached(
  usage: { requests: number; estimatedCostPaise: number },
  limits: AiPlanLimits,
): boolean {
  return usage.requests >= limits.monthlyRequests || usage.estimatedCostPaise >= limits.monthlyCostPaise;
}
