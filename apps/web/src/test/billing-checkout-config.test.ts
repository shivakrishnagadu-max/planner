import { describe, expect, it } from 'vitest';
import {
  isIOSUserAgent,
  RAZORPAY_CHECKOUT_CONFIG,
  razorpayCheckoutConfig,
} from '@/features/settings/BillingCard';

const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD_SAFARI =
  'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPADOS_DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const DESKTOP_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

describe('Razorpay checkout config', () => {
  it('hides UPI Collect so Android mobile web offers UPI intent (app) plus QR', () => {
    expect(razorpayCheckoutConfig(ANDROID_CHROME)).toEqual({
      display: {
        hide: [{ method: 'upi', flows: ['collect'] }],
      },
    });
    expect(razorpayCheckoutConfig(ANDROID_CHROME)).toBe(RAZORPAY_CHECKOUT_CONFIG);
  });

  it('keeps UPI-ID entry on iPhone (no config, Razorpay defaults stay)', () => {
    expect(razorpayCheckoutConfig(IPHONE_SAFARI)).toBeUndefined();
  });

  it('keeps UPI-ID entry on iPad, including iPadOS desktop-style UA with touch', () => {
    expect(razorpayCheckoutConfig(IPAD_SAFARI)).toBeUndefined();
    expect(razorpayCheckoutConfig(IPADOS_DESKTOP_UA, 5)).toBeUndefined();
  });

  it('still hides Collect on desktop (QR shown there)', () => {
    expect(razorpayCheckoutConfig(DESKTOP_CHROME)).toBe(RAZORPAY_CHECKOUT_CONFIG);
    // A real Mac (no touch points) is not treated as iOS.
    expect(isIOSUserAgent(IPADOS_DESKTOP_UA, 0)).toBe(false);
  });
});
