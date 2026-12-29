import { Crown } from 'lucide-react';
import { PageHeader } from '@/components/ui';
import { BillingCard } from '@/features/settings/BillingCard';

/**
 * Signed-in Upgrade tab: every plan option available to this account, with
 * checkout. Plans live here only — Settings no longer shows the plan card.
 */
export default function UpgradePage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Upgrade"
        icon={<Crown className="h-6 w-6" />}
        subtitle="Choose a plan for a full year. Paid plans include a daily WhatsApp reminder; no auto-renewal."
      />
      <BillingCard />
    </div>
  );
}
