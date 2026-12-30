import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Crown } from 'lucide-react';
import { toast } from 'sonner';
import {
  BILLING_PLANS,
  SUPPORT_EMAIL,
  type BillingMe,
  type CheckoutSession,
  type PaidPlanId,
} from '@lp/shared';
import { api } from '@/lib/api';
import { Button, Card, CardHeader } from '@/components/ui';

interface RazorpaySuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, handler: (response: unknown) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

let checkoutScript: Promise<boolean> | undefined;
function loadCheckoutScript(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  checkoutScript ??= new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      checkoutScript = undefined;
      resolve(false);
    };
    document.body.appendChild(script);
  });
  return checkoutScript;
}

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`;

/**
 * Razorpay Standard Checkout UPI intent config.
 *
 * Hiding the UPI Collect flow (typing a UPI ID) is Razorpay's documented
 * migration to UPI Intent: on mobile web checkout then offers UPI app intent
 * (e.g. PhonePe / Google Pay, which opens the app) plus QR, and on desktop
 * it shows QR, since intent needs a phone. Other methods (cards, netbanking,
 * wallets) keep Razorpay's default blocks — this only hides Collect.
 * Ref: razorpay.com/docs/announcements/upi-collect-migration/standard-integration
 *
 * Exception — iOS: UPI app intent on mobile web works in Chrome (Android);
 * iPhone Safari may still show QR only, so hiding Collect there would leave
 * no way to type a UPI ID. On iOS we therefore pass no config at all, which
 * keeps Razorpay's default UPI options (QR + UPI-ID entry) as the fallback.
 */
export const RAZORPAY_CHECKOUT_CONFIG = {
  display: {
    hide: [{ method: 'upi', flows: ['collect'] }],
  },
} as const;

/** True for iPhone/iPad/iPod, including iPadOS Safari's desktop-style UA. */
export function isIOSUserAgent(userAgent: string, maxTouchPoints = 0): boolean {
  return /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
}

/**
 * Checkout config for this device: hide UPI Collect (→ app intent) everywhere
 * except iOS, where `undefined` keeps the UPI-ID entry fallback.
 */
export function razorpayCheckoutConfig(
  userAgent: string = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  maxTouchPoints: number = typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
): typeof RAZORPAY_CHECKOUT_CONFIG | undefined {
  return isIOSUserAgent(userAgent, maxTouchPoints) ? undefined : RAZORPAY_CHECKOUT_CONFIG;
}

export function BillingCard() {
  const qc = useQueryClient();
  const [busyPlan, setBusyPlan] = useState<PaidPlanId | null>(null);
  const [paymentFailed, setPaymentFailed] = useState(false);
  const billing = useQuery({
    queryKey: ['billing', 'me'],
    queryFn: () => api.get<BillingMe>('/billing/me'),
  });

  const verify = useMutation({
    mutationFn: (r: RazorpaySuccess) =>
      api.post('/billing/verify', {
        razorpayOrderId: r.razorpay_order_id,
        razorpayPaymentId: r.razorpay_payment_id,
        razorpaySignature: r.razorpay_signature,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['billing'] });
      toast.success('Payment successful — your plan is active 🎉');
    },
    onError: (e) =>
      toast.error(
        `Payment received but verification failed: ${(e as Error).message}. It should activate automatically via webhook shortly.`,
      ),
    onSettled: () => setBusyPlan(null),
  });

  const startCheckout = async (plan: PaidPlanId) => {
    setPaymentFailed(false);
    setBusyPlan(plan);
    try {
      const session = await api.post<CheckoutSession>('/billing/checkout', { plan });
      if (session.foundingFallback) {
        toast.info('The founding offer has ended, so this checkout is at the Base price of ₹299/year.');
      }
      if (!(await loadCheckoutScript()) || !window.Razorpay) {
        toast.error('Could not load Razorpay checkout. Check your connection and try again.');
        setBusyPlan(null);
        return;
      }
      const checkoutConfig = razorpayCheckoutConfig();
      const rzp = new window.Razorpay({
        key: session.keyId,
        amount: session.amountPaise,
        currency: session.currency,
        name: session.name,
        description: session.description,
        order_id: session.razorpayOrderId,
        prefill: { name: session.prefill.name, email: session.prefill.email ?? undefined },
        // iOS: no config, so UPI-ID entry stays; elsewhere hide Collect for app intent.
        ...(checkoutConfig ? { config: checkoutConfig } : {}),
        theme: { color: '#1d2944' },
        handler: (response: RazorpaySuccess) => verify.mutate(response),
        modal: {
          ondismiss: () => {
            setBusyPlan(null);
            toast.info('Checkout cancelled — no payment was taken.');
          },
        },
      });
      rzp.on('payment.failed', () => {
        setBusyPlan(null);
        setPaymentFailed(true);
        toast.error('Payment failed. Please try again or use another payment method.');
      });
      rzp.open();
    } catch (e) {
      setBusyPlan(null);
      toast.error((e as Error).message);
    }
  };

  const me = billing.data;
  const entitlement = me?.entitlement;
  const currentName = entitlement ? BILLING_PLANS[entitlement.plan].name : 'Free';
  const expiry = entitlement?.periodEnd
    ? new Date(entitlement.periodEnd).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

  const options: { plan: PaidPlanId; label: string; hint: string; show: boolean }[] = [
    {
      plan: 'founding',
      label: `Founding — ${rupees(BILLING_PLANS.founding.amountPaise)}/year`,
      hint: 'First 100 customers · daily WhatsApp reminder included',
      show: Boolean(me?.foundingAvailable),
    },
    {
      plan: 'base',
      label: `Base — ${rupees(BILLING_PLANS.base.amountPaise)}/year`,
      hint: 'Full planner · daily WhatsApp reminder included',
      show: true, // Base ₹299 stays visible even while Founding is available
    },
    {
      plan: 'ai_premium',
      label: `AI Premium — ${rupees(BILLING_PLANS.ai_premium.amountPaise)}/year`,
      hint: 'AI assistant + extra features · daily WhatsApp reminder included',
      show: entitlement?.plan !== 'ai_premium' || !entitlement?.active,
    },
  ];

  return (
    <Card>
      <CardHeader title="Your plan" icon={<Crown className="h-4 w-4" />} subtitle="Paid plans include a daily WhatsApp reminder" />
      {billing.isLoading ? (
        <p className="text-sm text-muted">Loading your plan…</p>
      ) : billing.isError ? (
        <p className="text-sm text-muted">Could not load your plan right now.</p>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl bg-surface-2 px-3 py-2">
            <p className="text-sm font-semibold">
              Current plan: {currentName}
              {entitlement && entitlement.plan !== 'free' && !entitlement.active ? ' (expired)' : ''}
            </p>
            {expiry && entitlement?.plan !== 'free' && (
              <p className="text-xs text-muted">
                {entitlement?.active ? `Active until ${expiry}` : `Expired on ${expiry}`} · renewing extends your plan by one year
              </p>
            )}
          </div>
          {!me?.checkoutConfigured && (
            <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
              Online payments are being set up and will be available here shortly.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {options
              .filter((o) => o.show)
              .map((o) => (
                <div key={o.plan} className="min-w-0 rounded-xl border border-border px-3 py-3">
                  <p className="text-sm font-semibold">{o.label}</p>
                  <p className="mt-1 text-xs text-muted">{o.hint}</p>
                  <Button
                    className="mt-3"
                    size="sm"
                    disabled={!me?.checkoutConfigured || busyPlan !== null}
                    loading={busyPlan === o.plan}
                    onClick={() => startCheckout(o.plan)}
                  >
                    {entitlement?.active && entitlement.plan !== 'free' ? 'Renew / upgrade' : 'Upgrade'}
                  </Button>
                </div>
              ))}
          </div>
          {paymentFailed && (
            <p role="alert" className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
              Payment could not be completed. Please try again or use another payment method. If money was
              debited, contact support at{' '}
              <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Payment failed — Dayvune')}`} className="font-semibold text-primary hover:underline">
                {SUPPORT_EMAIL}
              </a>{' '}
              with your payment or order ID.
            </p>
          )}
          <p className="text-xs text-muted">
            Payments are processed securely by Razorpay (UPI, cards, netbanking and wallets as shown at checkout).
            Cancel renewal anytime; paid access continues until the end of the paid year.{' '}
            <Link to="/support?new=1&topic=billing" className="font-semibold text-primary hover:underline">
              Problem with a payment?
            </Link>
          </p>
        </div>
      )}
    </Card>
  );
}
