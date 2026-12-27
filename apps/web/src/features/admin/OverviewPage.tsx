import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { BILLING_PLANS, type AdminOverview, type PaidPlanId } from '@lp/shared';
import { api } from '@/lib/api';
import { qk, useMe } from '@/hooks/useMe';
import { fmtDateTime, useTimeZone } from '@/lib/dates';
import { Card, CardHeader, ErrorNote, Skeleton } from '@/components/ui';
import { rupees } from './parts';

function Tile({ label, value, note, to }: { label: string; value: ReactNode; note?: ReactNode; to?: string }) {
  const body = (
    <>
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="mt-1 font-display text-3xl font-extrabold">{value}</p>
      {note && <p className="mt-1 text-xs text-muted">{note}</p>}
    </>
  );
  return to ? (
    <Link to={to} className="card block p-5 transition hover:border-primary">
      {body}
    </Link>
  ) : (
    <Card>{body}</Card>
  );
}

const PLANS: PaidPlanId[] = ['founding', 'base', 'ai_premium'];

export default function OverviewPage() {
  const tz = useTimeZone();
  const team = useMe().data?.capabilities.supportTeam;
  const q = useQuery({ queryKey: qk.admin('overview'), queryFn: () => api.get<AdminOverview>('/manage/overview'), refetchInterval: 60_000 });
  if (q.isError) return <ErrorNote error={q.error} />;
  const d = q.data;
  if (!d) return <Skeleton className="h-64" />;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Users" value={d.users.total} note={`${d.users.new7} new in 7 days · ${d.users.new30} in 30 days`} to="/admin/users" />
        <Tile label="Paying users" value={d.paying.total} note={d.expired ? `${d.expired} more had a plan that ended` : 'With a plan running now'} to="/admin/users?plan=paying" />
        <Tile label="Payments this month" value={rupees(d.revenue.thisMonth)} note={`${rupees(d.revenue.lastMonth)} last month · before refunds`} />
        <Tile label="Needs attention" value={d.attention} note={d.attention ? 'Problems to look at' : 'Nothing to fix'} to="/admin/attention" />
        <Tile label="Plans ending in 7 days" value={d.expiring.in7} note={`${d.expiring.in30} in 30 days`} to="/admin/users?expiring=7" />
        <Tile label="WhatsApp messages on" value={d.whatsapp.on} note={`${d.whatsapp.paused} paused`} to="/admin/users?whatsapp=on" />
        <Tile
          label="Support waiting for a reply"
          value={d.support.waiting}
          note={d.support.oldestWaitingAt ? `Oldest since ${fmtDateTime(d.support.oldestWaitingAt, tz)}` : 'All answered'}
          to={team ? '/support/team' : undefined}
        />
        <Tile label="AI cost this month" value={rupees(d.ai.costPaise, 2)} note={`Estimated · ${d.ai.requests} requests`} />
      </div>
      <Card className="max-w-xl">
        <CardHeader title="Paying users by plan" />
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="pb-2 font-semibold">Plan</th>
              <th className="pb-2 text-right font-semibold">Price a year</th>
              <th className="pb-2 text-right font-semibold">Users</th>
            </tr>
          </thead>
          <tbody>
            {PLANS.map((p) => (
              <tr key={p} className="border-t border-border">
                <td className="py-2">
                  <Link to={`/admin/users?plan=${p}`} className="font-semibold text-primary hover:underline">{BILLING_PLANS[p].name}</Link>
                </td>
                <td className="py-2 text-right tabular-nums">{rupees(BILLING_PLANS[p].amountPaise)}</td>
                <td className="py-2 text-right font-semibold tabular-nums">{d.paying.byPlan[p]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
