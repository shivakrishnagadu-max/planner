import { createHmac } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

// Importing the billing module registers routes and runs config assertions.
process.env.AUTH_MODE = 'dev';
process.env.DEV_AUTH_SECRET = 'test-dev-secret-at-least-32-characters-long';
process.env.ASSISTANT_ACTION_SECRET = 'test-action-secret-at-least-32-characters';

let billing: typeof import('../src/modules/billing');
beforeAll(async () => {
  billing = await import('../src/modules/billing');
});

const hmac = (secret: string, payload: string) =>
  createHmac('sha256', secret).update(payload).digest('hex');

describe('verifyCheckoutSignature', () => {
  it('accepts a valid Razorpay checkout signature', () => {
    const sig = hmac('key_secret', 'order_123|pay_456');
    expect(billing.verifyCheckoutSignature('key_secret', 'order_123', 'pay_456', sig)).toBe(true);
  });

  it('rejects tampered order/payment/signature', () => {
    const sig = hmac('key_secret', 'order_123|pay_456');
    expect(billing.verifyCheckoutSignature('key_secret', 'order_999', 'pay_456', sig)).toBe(false);
    expect(billing.verifyCheckoutSignature('key_secret', 'order_123', 'pay_999', sig)).toBe(false);
    expect(billing.verifyCheckoutSignature('wrong_secret', 'order_123', 'pay_456', sig)).toBe(false);
    expect(billing.verifyCheckoutSignature('key_secret', 'order_123', 'pay_456', 'deadbeef')).toBe(false);
  });
});

describe('verifyWebhookSignature', () => {
  it('accepts HMAC of the raw body and rejects modified bodies', () => {
    const body = JSON.stringify({ event: 'payment.captured' });
    const sig = hmac('webhook_secret', body);
    expect(billing.verifyWebhookSignature('webhook_secret', body, sig)).toBe(true);
    expect(billing.verifyWebhookSignature('webhook_secret', `${body} `, sig)).toBe(false);
  });
});

describe('parseWebhookPayment', () => {
  it('extracts payment.captured payloads', () => {
    expect(
      billing.parseWebhookPayment({
        event: 'payment.captured',
        payload: { payment: { entity: { id: 'pay_1', order_id: 'order_1', amount: 9900, status: 'captured' } } },
      }),
    ).toEqual({ razorpayOrderId: 'order_1', razorpayPaymentId: 'pay_1', amountPaise: 9900 });
  });

  it('extracts order.paid payloads', () => {
    expect(
      billing.parseWebhookPayment({
        event: 'order.paid',
        payload: {
          payment: { entity: { id: 'pay_2', order_id: 'order_2', amount: 29900 } },
          order: { entity: { id: 'order_2', amount_paid: 29900 } },
        },
      }),
    ).toEqual({ razorpayOrderId: 'order_2', razorpayPaymentId: 'pay_2', amountPaise: 29900 });
  });

  it('ignores other events and malformed payloads', () => {
    expect(billing.parseWebhookPayment({ event: 'payment.failed', payload: {} })).toBeNull();
    expect(billing.parseWebhookPayment({ event: 'payment.captured', payload: {} })).toBeNull();
    expect(billing.parseWebhookPayment(null)).toBeNull();
  });
});
