import { BILLING_PLANS, type AdminUser } from '@lp/shared';
import { Badge } from '@/components/ui';

export const rupees = (paise: number, digits = 0) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

export const fmtDay = (iso: string, tz: string) => new Intl.DateTimeFormat(undefined, { timeZone: tz, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

/** "email_failed" → "Email failed" */
export const words = (s: string) => {
  const t = s.replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export function PlanBadge({ user }: { user: Pick<AdminUser, 'plan' | 'planActive'> }) {
  const name = BILLING_PLANS[user.plan].name;
  if (user.plan === 'free') return <Badge>{name}</Badge>;
  return user.planActive ? <Badge tone="success">{name}</Badge> : <Badge tone="danger">{name} · ended</Badge>;
}

export const WHATSAPP_LABEL = { on: 'On', paused: 'Paused', none: 'Not connected' } as const;
