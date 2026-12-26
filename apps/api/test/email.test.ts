import { describe, expect, it } from 'vitest';
import { buildPlanEmail, reminderTypeForExpiry } from '../src/core/email';

describe('buildPlanEmail', () => {
  it('payment completed includes plan, amount, payment id, expiry, manage link, refund', () => {
    const mail = buildPlanEmail({
      type: 'payment_completed', plan: 'base', amountPaise: 29900,
      paymentId: 'pay_123', periodEnd: '2027-12-26T00:00:00Z',
    });
    expect(mail.subject).toContain('Base');
    expect(mail.text).toContain('₹299');
    expect(mail.text).toContain('pay_123');
    expect(mail.text).toContain('https://www.dayvune.com/settings');
    expect(mail.text).toContain('dayvunecontact@gmail.com');
    expect(mail.text).toContain('7 days');
    expect(mail.html).toContain('Manage your plan');
  });
  it('renewal reminder says no auto-debit', () => {
    const mail = buildPlanEmail({ type: 'renewal_reminder_7d', plan: 'ai_premium', periodEnd: '2027-01-02T00:00:00Z' });
    expect(mail.subject).toContain('7 days');
    expect(mail.text).toContain('no auto-debit');
  });
});

describe('reminderTypeForExpiry', () => {
  const now = new Date('2026-12-26T03:30:00Z');
  const days = (n: number) => new Date(now.getTime() + n * 24 * 3600_000);
  it('classifies 7d, 1d, expired and none', () => {
    expect(reminderTypeForExpiry(days(7), now)).toBe('renewal_reminder_7d');
    expect(reminderTypeForExpiry(days(6.5), now)).toBe('renewal_reminder_7d');
    expect(reminderTypeForExpiry(days(1), now)).toBe('renewal_reminder_1d');
    expect(reminderTypeForExpiry(days(-0.5), now)).toBe('plan_expired');
    expect(reminderTypeForExpiry(days(3), now)).toBeNull();
    expect(reminderTypeForExpiry(days(-2), now)).toBeNull();
  });
});
