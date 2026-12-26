/**
 * Dayvune plan pricing. Public copy shows the founding offer for the first 100
 * customers to create urgency; the server internally allows 500 founding
 * purchases before falling back to the Base price.
 */
export const FOUNDING_PUBLIC_LIMIT = 100;
export const FOUNDING_INTERNAL_LIMIT = 500;

export const BILLING_PLANS = {
  free: { id: 'free', name: 'Free', amountPaise: 0 },
  founding: { id: 'founding', name: 'Founding', amountPaise: 9900 },
  base: { id: 'base', name: 'Base', amountPaise: 29900 },
  ai_premium: { id: 'ai_premium', name: 'AI Premium', amountPaise: 49900 },
} as const;

export type BillingPlanId = keyof typeof BILLING_PLANS;
export type PaidPlanId = Exclude<BillingPlanId, 'free'>;

export interface ResolvedCheckoutPlan {
  plan: PaidPlanId;
  amountPaise: number;
  founding: boolean;
  /** True when a founding request fell back to Base pricing. */
  foundingFallback: boolean;
}

/**
 * Decide what a checkout request actually charges. Founding pricing applies
 * only while paid founding purchases are below the internal limit and the
 * user has not already bought founding; otherwise it charges Base.
 */
export function resolveCheckoutPlan(
  requested: PaidPlanId,
  opts: { paidFoundingCount: number; alreadyFounding: boolean },
): ResolvedCheckoutPlan {
  if (requested === 'founding') {
    const eligible = !opts.alreadyFounding && opts.paidFoundingCount < FOUNDING_INTERNAL_LIMIT;
    if (eligible) return { plan: 'founding', amountPaise: BILLING_PLANS.founding.amountPaise, founding: true, foundingFallback: false };
    return { plan: 'base', amountPaise: BILLING_PLANS.base.amountPaise, founding: false, foundingFallback: true };
  }
  return {
    plan: requested,
    amountPaise: BILLING_PLANS[requested].amountPaise,
    founding: false,
    foundingFallback: false,
  };
}

/** One calendar year after `from` (UTC), e.g. 2026-12-26 → 2027-12-26. */
export function addOneYear(from: Date): Date {
  const d = new Date(from);
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d;
}

/**
 * Entitlement period for a successful payment. A renewal/upgrade bought while
 * a paid period is still running extends expiry by one year from the current
 * period end; otherwise the year starts now.
 */
export function entitlementPeriod(
  now: Date,
  existing: { periodStart: Date | null; periodEnd: Date | null } | null,
): { periodStart: Date; periodEnd: Date } {
  if (existing?.periodEnd && existing.periodEnd > now) {
    return { periodStart: existing.periodStart ?? now, periodEnd: addOneYear(existing.periodEnd) };
  }
  return { periodStart: now, periodEnd: addOneYear(now) };
}

export function isEntitlementActive(
  e: { plan: BillingPlanId; status: string; periodEnd: Date | string | null },
  now = new Date(),
): boolean {
  if (e.plan === 'free') return true;
  if (e.status !== 'active' || !e.periodEnd) return false;
  return new Date(e.periodEnd) > now;
}
