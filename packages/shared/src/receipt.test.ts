import { describe, expect, it } from 'vitest';
import { DEFAULT_SCAN_LIMITS, ScanLimits, readReceiptFields } from './receipt';

const opts = { today: '2026-12-28', currency: 'INR' };
const good = { is_receipt: true, merchant: 'Green Basket Stores', total: 686, currency: 'INR', date: '2026-12-27', paid_by: 'upi' };

describe('readReceiptFields', () => {
  it('keeps clear values', () => {
    expect(readReceiptFields(good, opts)).toEqual({ amount: 686, merchant: 'Green Basket Stores', date: '2026-12-27', paymentMethod: 'upi', otherCurrency: null });
    expect(readReceiptFields({ ...good, total: '1,460.50' }, opts)!.amount).toBe(1460.5);
  });
  it('leaves anything unclear empty instead of guessing', () => {
    const f = readReceiptFields({ is_receipt: true, merchant: ' ', total: null, currency: null, date: null, paid_by: 'cheque' }, opts);
    expect(f).toEqual({ amount: null, merchant: null, date: null, paymentMethod: null, otherCurrency: null });
    for (const total of [0, -5, 'abc', '', 1e15, {}]) expect(readReceiptFields({ ...good, total }, opts)!.amount).toBeNull();
    for (const date of ['2026-12-29', '2020-01-01', '27/12/2026', '2026-02-31']) expect(readReceiptFields({ ...good, date }, opts)!.date).toBeNull();
  });
  it('does not treat another currency as the person\'s own', () => {
    expect(readReceiptFields({ ...good, currency: 'usd' }, opts)).toMatchObject({ amount: null, otherCurrency: 'USD' });
    expect(readReceiptFields({ ...good, currency: 'usd' }, { ...opts, currency: null })).toMatchObject({ amount: 686, otherCurrency: null });
  });
  it('drops phone and tax numbers from the shop name', () => {
    expect(readReceiptFields({ ...good, merchant: 'Corner Cafe +91 98765 43210' }, opts)!.merchant).toBe('Corner Cafe');
    expect(readReceiptFields({ ...good, merchant: 'Shop 24' }, opts)!.merchant).toBe('Shop 24');
  });
  it('says when it is not a receipt', () => {
    expect(readReceiptFields({ ...good, is_receipt: false }, opts)).toBeNull();
    expect(readReceiptFields('hello', opts)).toBeNull();
  });
});

describe('ScanLimits', () => {
  it('accepts 0 to 1000 whole numbers for every plan', () => {
    expect(ScanLimits.parse(DEFAULT_SCAN_LIMITS)).toEqual(DEFAULT_SCAN_LIMITS);
    expect(ScanLimits.safeParse({ ...DEFAULT_SCAN_LIMITS, free: 0 }).success).toBe(true);
    for (const free of [-1, 1.5, 1001, '5']) expect(ScanLimits.safeParse({ ...DEFAULT_SCAN_LIMITS, free }).success).toBe(false);
  });
});
