import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, Inbox } from 'lucide-react';
import { SUPPORT_TOPICS, type SupportStatus, type TeamSupportRequest } from '@lp/shared';
import { api } from '@/lib/api';
import { qk, useMe } from '@/hooks/useMe';
import { fmtDateTime, useTimeZone } from '@/lib/dates';
import { Card, EmptyState, ErrorNote, PageHeader, Skeleton, Tabs } from '@/components/ui';

export default function TeamInboxPage() {
  const me = useMe();
  const tz = useTimeZone();
  const [status, setStatus] = useState<SupportStatus>('waiting');
  const allowed = me.data?.capabilities.supportTeam;
  const list = useQuery({
    queryKey: [...qk.support, 'team', status],
    queryFn: () => api.get<TeamSupportRequest[]>(`/support/team/requests?status=${status}`),
    refetchInterval: 30_000,
    enabled: allowed === true,
  });
  if (allowed === false) return <Navigate to="/support" replace />;

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/support" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> Help & support
      </Link>
      <PageHeader title="Team inbox" icon={<Inbox className="h-6 w-6" />} subtitle="Requests from people using Dayvune." />
      <Tabs
        className="mb-4"
        value={status}
        onChange={setStatus}
        options={[
          { value: 'waiting', label: 'Needs a reply' },
          { value: 'answered', label: 'Answered' },
          { value: 'closed', label: 'Closed' },
        ]}
      />
      <Card>
        {list.isError ? (
          <ErrorNote error={list.error} />
        ) : !list.data ? (
          <Skeleton className="h-24" />
        ) : !list.data.length ? (
          <EmptyState icon={<Inbox className="h-6 w-6" />} title={status === 'waiting' ? 'All caught up' : 'Nothing here yet'} />
        ) : (
          <ul className="divide-y divide-border">
            {list.data.map((r) => (
              <li key={r.id}>
                <Link to={`/support/team/${r.id}`} className="flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-surface-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{r.subject}</p>
                    <p className="truncate text-xs text-muted">
                      #{r.ref} · {SUPPORT_TOPICS[r.topic].label} · {r.userName} · {fmtDateTime(r.lastMessageAt, tz)}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
