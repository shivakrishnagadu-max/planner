import type { BillingPlanId } from './billing';

export type AiFeature = 'assistant' | 'plan_my_day' | 'food_estimate' | 'diary_summary' | 'tiny_step' | 'receipt_scan';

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

export interface AiRates {
  /** Paise per 1M tokens. */
  input: number;
  output: number;
}

/**
 * Azure Global Standard list prices (checked 2026-12-28) at ₹95/US$, a little above the market rate
 * so caps stay on the safe side. Estimates for caps and reporting, not invoices.
 */
export const AI_MODEL_RATES: Record<string, AiRates> = {
  'gpt-4o-mini': { input: 1425, output: 5700 }, // US$0.15 / US$0.60
  'gpt-4.1-mini': { input: 3800, output: 15200 }, // US$0.40 / US$1.60
  'gpt-6-luna': { input: 950, output: 4750 }, // US$0.10 / US$0.50
};

/** Rates for a model or deployment name, with or without a date at the end. Unknown = the dearest one we know. */
export function aiRatesFor(model: string | null | undefined): AiRates {
  const name = Object.keys(AI_MODEL_RATES).find((k) => model === k || model?.startsWith(`${k}-20`));
  return AI_MODEL_RATES[name ?? 'gpt-4.1-mini']!;
}

export function estimateAiCostPaise(
  promptTokens: number,
  completionTokens: number,
  rates: AiRates,
): number {
  const safe = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
  return (
    (safe(promptTokens) * safe(rates.input) +
      safe(completionTokens) * safe(rates.output)) /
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
