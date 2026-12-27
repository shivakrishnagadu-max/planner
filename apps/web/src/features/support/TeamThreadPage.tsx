import { Link, Navigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check } from 'lucide-react';
import { toast } from 'sonner';
import { SUPPORT_TOPICS, isPaymentTopic, type TeamSupportThread } from '@lp/shared';
import { api } from '@/lib/api';
import { qk, useMe } from '@/hooks/useMe';
import { fmtDateTime, useTimeZone } from '@/lib/dates';
import { Button, Card, CardHeader, ErrorNote, Skeleton } from '@/components/ui';
import { Messages, ReplyBox, StatusBadge } from './parts';

export default function TeamThreadPage() {
  const { id = '' } = useParams();
  const me = useMe();
  const tz = useTimeZone();
  const qc = useQueryClient();
  const allowed = me.data?.capabilities.supportTeam;
  const key = [...qk.support, 'team', 'thread', id];
  const q = useQuery({ queryKey: key, queryFn: () => api.get<TeamSupportThread>(`/support/team/requests/${id}`), refetchInterval: 15_000, enabled: allowed === true });
  const t = q.data;
  const refresh = () => qc.invalidateQueries({ queryKey: qk.support });

  const reply = useMutation({
    mutationFn: (message: string) => api.post<TeamSupportThread>(`/support/team/requests/${id}/messages`, { message }),
    onSuccess: (thread) => {
      qc.setQueryData(key, thread);
      refresh();
      toast.success('Reply sent');
    },
  });
  const close = useMutation({
    mutationFn: () => api.post(`/support/team/requests/${id}/close`),
    onSuccess: () => {
      refresh();
      toast.success('Request closed');
    },
    onError: (e) => toast.error((e as Error).message),
  });
  if (allowed === false) return <Navigate to="/support" replace />;

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/support/team" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> Team inbox
      </Link>
      {!t ? (
        q.isError ? <ErrorNote error={q.error} /> : <Skeleton className="h-64" />
      ) : (
        <div className="space-y-4">
          <Card>
            <div className="mb-5 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h1 className="break-words text-xl font-extrabold">{t.subject}</h1>
                <p className="break-words text-xs text-muted">
                  #{t.ref} · {SUPPORT_TOPICS[t.topic].label} · {t.userName}
                  {t.userEmail && ` · ${t.userEmail}`}
                </p>
              </div>
              <StatusBadge status={t.status} team />
            </div>
            <Messages messages={t.messages} me="team" otherName={t.userName} />
            <ReplyBox
              label="Reply as Dayvune support"
              onSend={reply.mutateAsync}
              pending={reply.isPending}
              error={reply.error}
              extra={
                t.status !== 'closed' && (
                  <Button type="button" variant="outline" loading={close.isPending} onClick={() => close.mutate()}>
                    <Check className="h-4 w-4" /> Close request
                  </Button>
                )
              }
            />
          </Card>
          {isPaymentTopic(t.topic) && (
            <Card>
              <CardHeader title="Their orders" subtitle="Refunds are made in the Razorpay dashboard" />
              {!t.orders.length ? (
                <p className="text-sm text-muted">No orders on this account.</p>
              ) : (
                <ul className="space-y-2">
                  {t.orders.map((o) => (
                    <li key={o.razorpayOrderId ?? o.createdAt} className="break-words rounded-xl bg-surface-2 px-3 py-2 text-xs">
                      <p className="text-sm font-semibold">
                        {o.plan} · ₹{(o.amountPaise / 100).toLocaleString('en-IN')} · {o.status}
                      </p>
                      <p className="text-muted">{fmtDateTime(o.paidAt ?? o.createdAt, tz)}</p>
                      <p className="text-muted">Order {o.razorpayOrderId ?? '—'} · Payment {o.razorpayPaymentId ?? '—'}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
