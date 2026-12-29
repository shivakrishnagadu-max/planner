/**
 * Receipt scanning: what the picture reader may return, and the monthly scan limits an admin can
 * change. Nothing here is saved by itself: the fields only fill in a form the person checks.
 */
import { z } from 'zod';
import type { BillingPlanId } from './billing';
import { roundMoney } from './money';
import { addDays } from './time';
import { IsoDate, Money, PaymentMethod } from './schemas';

/** Used until an admin saves other numbers in Admin → Limits. 0 turns scanning off for a plan. */
export const DEFAULT_SCAN_LIMITS: Record<BillingPlanId, number> = { free: 5, founding: 30, base: 30, ai_premium: 30 };

const Limit = z.number().int('Use whole numbers').min(0, 'Use 0 or more').max(1000, 'Use 1,000 or less');
export const ScanLimits = z.object({ free: Limit, founding: Limit, base: Limit, ai_premium: Limit });
export type ScanLimits = z.infer<typeof ScanLimits>;

export interface AdminScanLimits {
  limits: ScanLimits;
  defaults: ScanLimits;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface ReceiptFields {
  /** null = could not be read for certain; the person types it in. */
  amount: number | null;
  merchant: string | null;
  date: string | null;
  paymentMethod: z.infer<typeof PaymentMethod> | null;
  /** Set when the receipt is in another currency than the person's Money page. */
  otherCurrency: string | null;
}

export interface ReceiptScan extends ReceiptFields {
  tags: { ids: string[]; how: 'previous' | 'matched' } | null;
  /** An expense with the same name, amount and day is already saved. */
  duplicate: boolean;
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * Turn the model's answer into safe form values. Anything missing, odd or out of range becomes
 * null, never a guess. Returns null when the picture is not a receipt.
 */
export function readReceiptFields(raw: unknown, opts: { today: string; currency: string | null }): ReceiptFields | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.is_receipt !== true) return null;

  const code = text(r.currency).toUpperCase();
  const otherCurrency = opts.currency && /^[A-Z]{3}$/.test(code) && code !== opts.currency ? code : null;

  const n = typeof r.total === 'number' ? r.total : Number(text(r.total).replace(/,/g, '') || NaN);
  const amount = Money.safeParse(roundMoney(n));

  const merchant = text(r.merchant)
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/(?:\+?\d[\s-]?){7,}/g, ' ') // phone, GST or bill numbers printed next to the name
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);

  const date = IsoDate.safeParse(r.date);
  const method = PaymentMethod.safeParse(text(r.paid_by).toLowerCase());
  return {
    amount: amount.success && !otherCurrency ? amount.data : null,
    merchant: merchant || null,
    date: date.success && date.data <= opts.today && date.data >= addDays(opts.today, -366) ? date.data : null,
    paymentMethod: method.success ? method.data : null,
    otherCurrency,
  };
}
