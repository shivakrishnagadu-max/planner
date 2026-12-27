import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { BILLING_PLANS, SUPPORT_TOPICS, type AdminUserDetail, type BillingPlanId } from '@lp/shared';
import { api } from '@/lib/api';
import { qk, useMe } from '@/hooks/useMe';
import { fmtDate, fmtDateTime, useTimeZone } from '@/lib/dates';
import { Badge, Card, CardHeader, ErrorNote, Skeleton } from '@/components/ui';
import { StatusBadge } from '@/features/support/parts';
import { fmtDay, PlanBadge, rupees, WHATSAPP_LABEL, words } from './parts';

const TONE: Record<string, 'success' | 'danger' | 'default'> = { paid: 'success', sent: 'success', delivered: 'success', failed: 'danger' };
const State = ({ value }: { value: string }) => <Badge tone={TONE[value] ?? 'default'}>{words(value)}</Badge>;

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="break-words text-sm font-semibold">{children}</dd>
    </div>
  );
}

function Rows({ empty, children }: { empty: string; children: ReactNode[] }) {
  return children.length ? <ul className="divide-y divide-border">{children}</ul> : <p className="text-sm text-muted">{empty}</p>;
}

function Row({ title, note, state }: { title: ReactNode; note?: ReactNode; state?: ReactNode }) {
  return (
    <li className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-sm font-semibold">{title}</p>
        {note && <p className="break-words text-xs text-muted">{note}</p>}
      </div>
      {state}
    </li>
  );
}

export default function UserPage() {
  const { id = '' } = useParams();
  const tz = useTimeZone();
  const team = useMe().data?.capabilities.supportTeam;
  const q = useQuery({ queryKey: qk.admin('user', id), queryFn: () => api.get<AdminUserDetail>(`/manage/users/${id}`) });
  const u = q.data;
  return (
    <div>
      <Link to="/admin/users" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> Users
      </Link>
      {q.isError ? (
        <ErrorNote error={q.error} />
      ) : !u ? (
        <Skeleton className="h-64" />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card className="lg:col-span-2">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="break-words text-xl font-extrabold">{u.displayName}</h2>
                <p className="break-words text-sm text-muted">{u.email ?? 'No email'}</p>
              </div>
              <PlanBadge user={u} />
            </div>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Fact label="Joined">{fmtDay(u.createdAt, tz)}</Fact>
              <Fact label="Time zone">{u.timezone}</Fact>
              <Fact label={u.planActive ? 'Plan ends' : 'Plan ended'}>{u.periodEnd && u.plan !== 'free' ? fmtDay(u.periodEnd, tz) : '—'}</Fact>
              <Fact label="Founding customer">{u.founding ? 'Yes' : 'No'}</Fact>
            </dl>
          </Card>
          <Card>
            <CardHeader title="Payments" subtitle="Refunds are made in the Razorpay dashboard" />
            <Rows empty="No orders.">
              {u.orders.map((o) => (
                <Row
                  key={o.razorpayOrderId ?? o.createdAt}
                  title={`${BILLING_PLANS[o.plan as BillingPlanId]?.name ?? o.plan} · ${rupees(o.amountPaise)}`}
                  note={
                    <>
                      {fmtDay(o.paidAt ?? o.createdAt, tz)}
                      <br />
                      Order {o.razorpayOrderId ?? '—'} · Payment {o.razorpayPaymentId ?? '—'}
                    </>
                  }
                  state={o.status === 'created' ? <Badge>Not completed</Badge> : <State value={o.status} />}
                />
              ))}
            </Rows>
          </Card>
          <Card>
            <CardHeader title="Plan emails" />
            <Rows empty="None sent yet.">{u.emails.map((m) => <Row key={m.id} title={words(m.type)} note={[fmtDateTime(m.createdAt, tz), m.error].filter(Boolean).join(' · ')} state={<State value={m.status} />} />)}</Rows>
          </Card>
          <Card>
            <CardHeader title="WhatsApp" />
            <dl className="mb-3 grid grid-cols-3 gap-4">
              <Fact label="Good morning">{WHATSAPP_LABEL[u.whatsapp]}</Fact>
              <Fact label="Number">{u.whatsappDetail.phoneHint ?? '—'}</Fact>
              <Fact label="Sent at">{u.whatsappDetail.sendAt ?? '—'}</Fact>
            </dl>
            {u.whatsapp === 'on' && !(u.planActive && u.plan !== 'free') && <p className="mb-2 text-xs text-muted">Not sending: WhatsApp messages need an active paid plan.</p>}
            <Rows empty="No messages yet.">{u.whatsappDetail.deliveries.map((m) => <Row key={m.date} title={fmtDate(m.date, { day: 'numeric', month: 'short' })} note={m.error} state={<State value={m.status} />} />)}</Rows>
          </Card>
          <Card>
            <CardHeader title="AI use this month" />
            <dl className="grid grid-cols-2 gap-4">
              <Fact label="Requests">{u.ai.requests} of {u.ai.limits.monthlyRequests}</Fact>
              <Fact label="Estimated cost">{rupees(u.ai.costPaise, 2)} of {rupees(u.ai.limits.monthlyCostPaise)}</Fact>
            </dl>
          </Card>
          <Card>
            <CardHeader title="Support requests" />
            <Rows empty="None.">
              {u.support.map((r) => (
                <Row
                  key={r.id}
                  title={team ? <Link to={`/support/team/${r.id}`} className="text-primary hover:underline">#{r.ref} · {SUPPORT_TOPICS[r.topic].label}</Link> : `#${r.ref} · ${SUPPORT_TOPICS[r.topic].label}`}
                  note={fmtDateTime(r.lastMessageAt, tz)}
                  state={<StatusBadge status={r.status} team />}
                />
              ))}
            </Rows>
          </Card>
          <Card>
            <CardHeader title="Who viewed this page" subtitle="Admin visits are recorded" />
            <Rows empty="Nobody yet.">{u.views.map((v) => <Row key={v.at} title={v.by} note={fmtDateTime(v.at, tz)} />)}</Rows>
          </Card>
        </div>
      )}
    </div>
  );
}
