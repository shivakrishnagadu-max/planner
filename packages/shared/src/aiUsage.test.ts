import { describe, expect, it } from 'vitest';
import { AI_PLAN_LIMITS, aiMonthBounds, estimateAiCostPaise, isAiLimitReached } from './aiUsage';

describe('AI plan limits', () => {
  it('defaults Free 20/₹5, Founding+Base 100/₹25, AI Premium 1000/₹150', () => {
    expect(AI_PLAN_LIMITS.free).toEqual({ monthlyRequests: 20, monthlyCostPaise: 500 });
    expect(AI_PLAN_LIMITS.founding).toEqual({ monthlyRequests: 100, monthlyCostPaise: 2500 });
    expect(AI_PLAN_LIMITS.base).toEqual({ monthlyRequests: 100, monthlyCostPaise: 2500 });
    expect(AI_PLAN_LIMITS.ai_premium).toEqual({ monthlyRequests: 1000, monthlyCostPaise: 15000 });
  });
  it('estimates gpt-4.1-mini cost in paise', () => {
    // 1M input = 3600 paise, 1M output = 14400 paise.
    expect(estimateAiCostPaise(1_000_000, 0)).toBe(3600);
    expect(estimateAiCostPaise(0, 1_000_000)).toBe(14400);
    expect(estimateAiCostPaise(1000, 500)).toBeCloseTo(10.8);
    expect(estimateAiCostPaise(-5, Number.NaN)).toBe(0);
  });
  it('reaches limit on requests or cost', () => {
    expect(isAiLimitReached({ requests: 20, estimatedCostPaise: 0 }, AI_PLAN_LIMITS.free)).toBe(true);
    expect(isAiLimitReached({ requests: 1, estimatedCostPaise: 500 }, AI_PLAN_LIMITS.free)).toBe(true);
    expect(isAiLimitReached({ requests: 19, estimatedCostPaise: 499 }, AI_PLAN_LIMITS.free)).toBe(false);
  });
  it('uses UTC calendar month bounds', () => {
    const { start, resetAt } = aiMonthBounds(new Date('2026-12-26T20:00:00Z'));
    expect(start.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(resetAt.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});
