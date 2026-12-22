import { describe, expect, it } from 'vitest';
import { advanceDue, guessCurrency, monthBounds, shiftMonth } from './money';
import { BillPatch, ExpenseInput, ExpensePatch, GoalPatch, MilestonePatch, Money, TaskPatch } from './schemas';

describe('patch schemas', () => {
  it('never fill in defaults, so a partial update only changes what was sent', () => {
    expect(TaskPatch.parse({ title: 'x' })).toEqual({ title: 'x' });
    expect(GoalPatch.parse({ title: 'g' })).toEqual({ title: 'g' });
    expect(MilestonePatch.parse({ title: 'm' })).toEqual({ title: 'm' });
    expect(ExpensePatch.parse({ amount: 5 })).toEqual({ amount: 5 });
    expect(BillPatch.parse({ name: 'b' })).toEqual({ name: 'b' });
  });
});

describe('money helpers', () => {
  it('rolls bill due dates without month-end drift', () => {
    expect(advanceDue('2027-01-31', 'monthly', 31)).toBe('2027-02-28');
    expect(advanceDue('2027-02-28', 'monthly', 31)).toBe('2027-03-31');
    expect(advanceDue('2028-01-31', 'monthly', 31)).toBe('2028-02-29');
    expect(advanceDue('2026-11-15', 'quarterly', 15)).toBe('2027-02-15');
    expect(advanceDue('2026-12-28', 'weekly', 28)).toBe('2027-01-04');
    expect(advanceDue('2026-02-28', 'yearly', 29)).toBe('2027-02-28');
  });

  it('computes month windows', () => {
    expect(monthBounds('2028-02')).toEqual({ first: '2028-02-01', last: '2028-02-29', days: 29 });
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });

  it('suggests a currency from the time zone', () => {
    expect(guessCurrency('Asia/Calcutta')).toBe('INR');
    expect(guessCurrency('Europe/London')).toBe('GBP');
    expect(guessCurrency('Europe/Berlin')).toBe('EUR');
    expect(guessCurrency('Etc/UTC')).toBe('USD');
  });

  it('validates amounts', () => {
    expect(Money.safeParse(12.5).success).toBe(true);
    expect(Money.safeParse(0.1 + 0.2).success).toBe(true); // float noise is fine
    expect(Money.safeParse(1.234).success).toBe(false);
    expect(Money.safeParse(0).success).toBe(false);
    expect(ExpenseInput.safeParse({ amount: 10, description: ' ', spentAt: '2026-12-21T10:00:00Z' }).success).toBe(false);
  });
});
