import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check } from 'lucide-react';
import { toast } from 'sonner';
import { SUPPORT_TOPICS, type SupportThread } from '@lp/shared';
import { api } from '@/lib/api';
import { qk } from '@/hooks/useMe';
import { Button, Card, ErrorNote, Skeleton } from '@/components/ui';
import { Messages, ReplyBox, StatusBadge, SUPPORT_HOURS } from './parts';

export default function SupportThreadPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const key = [...qk.support, id];
  const q = useQuery({ queryKey: key, queryFn: () => api.get<SupportThread>(`/support/requests/${id}`), refetchInterval: 15_000 });
  const t = q.data;

  // Seeing the reply marks it read (again if another arrives while the page is open).
  const unreadAt = t?.unread ? t.lastMessageAt : null;
  useEffect(() => {
    if (!unreadAt) return;
    api
      .post(`/support/requests/${id}/read`)
      .then(() => {
        qc.invalidateQueries({ queryKey: qk.support });
        qc.invalidateQueries({ queryKey: qk.notifications });
      })
      .catch(() => undefined);
  }, [unreadAt, id, qc]);

  const send = useMutation({
    mutationFn: (message: string) => api.post<SupportThread>(`/support/requests/${id}/messages`, { message }),
    onSuccess: (thread) => {
      qc.setQueryData(key, thread);
      qc.invalidateQueries({ queryKey: qk.support });
    },
  });
  const close = useMutation({
    mutationFn: () => api.post(`/support/requests/${id}/close`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.support });
      toast.success('Glad it’s sorted!');
    },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/support" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" /> Help & support
      </Link>
      {!t ? (
        q.isError ? <ErrorNote error={q.error} /> : <Skeleton className="h-64" />
      ) : (
        <Card>
          <div className="mb-5 flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h1 className="break-words text-xl font-extrabold">{t.subject}</h1>
              <p className="text-xs text-muted">Request #{t.ref} · {SUPPORT_TOPICS[t.topic].label}</p>
            </div>
            <StatusBadge status={t.status} />
          </div>
          <Messages messages={t.messages} me="user" otherName="Dayvune support" />
          {t.status === 'waiting' && <p className="mt-4 text-xs text-muted">{SUPPORT_HOURS} You’ll get a notification in the app.</p>}
          <ReplyBox
            label={t.status === 'closed' ? 'Need more help? Write here to reopen this request' : 'Add a message'}
            onSend={send.mutateAsync}
            pending={send.isPending}
            error={send.error}
            extra={
              t.status !== 'closed' && (
                <Button type="button" variant="outline" loading={close.isPending} onClick={() => close.mutate()}>
                  <Check className="h-4 w-4" /> This is sorted
                </Button>
              )
            }
          />
        </Card>
      )}
    </div>
  );
}
