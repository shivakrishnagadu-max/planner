import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import type { AdminIssue, AdminIssueKind } from '@lp/shared';
import { api } from '@/lib/api';
import { qk } from '@/hooks/useMe';
import { fmtDateTime, useTimeZone } from '@/lib/dates';
import { Card, CardHeader, EmptyState, ErrorNote, Skeleton } from '@/components/ui';

const GROUPS: { kind: AdminIssueKind; title: string; help: string }[] = [
  { kind: 'paid_not_active', title: 'Paid, but no active plan', help: 'Check the payment in Razorpay' },
  { kind: 'email_failed', title: 'Plan emails that failed', help: 'Last 30 days' },
  { kind: 'whatsapp_failed', title: 'WhatsApp messages that failed', help: 'Last 7 days, latest per person' },
  { kind: 'ai_near_limit', title: 'Near or at their AI limit', help: '80% or more of this month’s limit' },
];

export default function AttentionPage() {
  const tz = useTimeZone();
  const q = useQuery({ queryKey: qk.admin('attention'), queryFn: () => api.get<AdminIssue[]>('/manage/attention'), refetchInterval: 60_000 });
  if (q.isError) return <ErrorNote error={q.error} />;
  if (!q.data) return <Skeleton className="h-64" />;
  if (!q.data.length)
    return (
      <Card>
        <EmptyState icon={<CircleCheck className="h-6 w-6" />} title="Nothing needs attention" text="Payments, emails, WhatsApp messages and AI limits all look fine." />
      </Card>
    );
  return (
    <div className="space-y-4">
      {GROUPS.map((g) => {
        const items = q.data.filter((i) => i.kind === g.kind);
        if (!items.length) return null;
        return (
          <Card key={g.kind}>
            <CardHeader title={`${g.title} (${items.length})`} subtitle={g.help} />
            <ul className="divide-y divide-border">
              {items.map((i, n) => (
                <li key={`${i.userId}-${n}`} className="py-2.5">
                  <Link to={`/admin/users/${i.userId}`} className="text-sm font-semibold text-primary hover:underline">{i.userName}</Link>
                  <span className="break-all text-xs text-muted"> {i.userEmail}</span>
                  <p className="break-words text-sm first-letter:uppercase">{i.detail}</p>
                  {i.at && <p className="text-xs text-muted">{fmtDateTime(i.at, tz)}</p>}
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}
