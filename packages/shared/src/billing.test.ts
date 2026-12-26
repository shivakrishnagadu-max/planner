import { describe, expect, it } from 'vitest';
import {
  addOneYear,
  entitlementPeriod,
  isEntitlementActive,
  resolveCheckoutPlan,
} from './billing';

describe('resolveCheckoutPlan', () => {
  it('charges founding ₹99 while under the internal 500 limit', () => {
    expect(resolveCheckoutPlan('founding', { paidFoundingCount: 499, alreadyFounding: false })).toEqual({
      plan: 'founding',
      amountPaise: 9900,
      founding: true,
      foundingFallback: false,
    });
  });

  it('falls back to Base ₹299 at/after 500 paid founding purchases', () => {
    expect(resolveCheckoutPlan('founding', { paidFoundingCount: 500, alreadyFounding: false })).toEqual({
      plan: 'base',
      amountPaise: 29900,
      founding: false,
      foundingFallback: true,
    });
  });

  it('falls back to Base when the user already bought founding', () => {
    const r = resolveCheckoutPlan('founding', { paidFoundingCount: 3, alreadyFounding: true });
    expect(r.plan).toBe('base');
    expect(r.amountPaise).toBe(29900);
  });

  it('charges Base and AI Premium at list price', () => {
    expect(resolveCheckoutPlan('base', { paidFoundingCount: 0, alreadyFounding: false }).amountPaise).toBe(29900);
    expect(resolveCheckoutPlan('ai_premium', { paidFoundingCount: 0, alreadyFounding: false }).amountPaise).toBe(49900);
  });
});

describe('entitlementPeriod', () => {
  const now = new Date('2026-12-26T10:00:00Z');

  it('starts a one-year period now for a new purchase', () => {
    expect(entitlementPeriod(now, null)).toEqual({
      periodStart: now,
      periodEnd: new Date('2027-12-26T10:00:00Z'),
    });
  });

  it('extends from the current period end on renewal while active', () => {
    const existing = { periodStart: new Date('2026-06-01T00:00:00Z'), periodEnd: new Date('2027-06-01T00:00:00Z') };
    expect(entitlementPeriod(now, existing).periodEnd).toEqual(new Date('2028-06-01T00:00:00Z'));
  });

  it('restarts from now when the previous period already expired', () => {
    const existing = { periodStart: new Date('2025-01-01T00:00:00Z'), periodEnd: new Date('2026-01-01T00:00:00Z') };
    expect(entitlementPeriod(now, existing).periodEnd).toEqual(addOneYear(now));
  });
});

describe('isEntitlementActive', () => {
  const now = new Date('2026-12-26T10:00:00Z');
  it('treats free as active and expired paid plans as inactive', () => {
    expect(isEntitlementActive({ plan: 'free', status: 'active', periodEnd: null }, now)).toBe(true);
    expect(isEntitlementActive({ plan: 'base', status: 'active', periodEnd: '2027-12-26T10:00:00Z' }, now)).toBe(true);
    expect(isEntitlementActive({ plan: 'base', status: 'active', periodEnd: '2026-12-26T09:00:00Z' }, now)).toBe(false);
    expect(isEntitlementActive({ plan: 'base', status: 'cancelled', periodEnd: '2027-12-26T10:00:00Z' }, now)).toBe(false);
  });
});
