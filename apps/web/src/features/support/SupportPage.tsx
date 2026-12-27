import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Inbox, LifeBuoy, MessageCircle, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { SUPPORT_MESSAGE_MAX, SUPPORT_TOPICS, SUPPORT_TOPIC_IDS, isSupportTopic, type SupportRequest, type SupportThread, type SupportTopic } from '@lp/shared';
import { api } from '@/lib/api';
import { qk, useMe } from '@/hooks/useMe';
import { fmtDateTime, useTimeZone } from '@/lib/dates';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorNote, Field, Input, Modal, PageHeader, Select, Skeleton, Textarea } from '@/components/ui';
import { EmailLink, StatusBadge, SUPPORT_HOURS } from './parts';

function NewRequest({ initialTopic, onClose }: { initialTopic: SupportTopic | ''; onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [topic, setTopic] = useState<SupportTopic | ''>(initialTopic);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const send = useMutation({
    mutationFn: () => api.post<SupportThread>('/support/requests', { topic, subject, message }),
    onSuccess: (t) => {
      qc.setQueryData([...qk.support, t.id], t);
      qc.invalidateQueries({ queryKey: qk.support });
      toast.success('Sent. We’ll reply here in the app.');
      navigate(`/support/${t.id}`, { replace: true });
    },
  });
  const ready = topic !== '' && subject.trim().length >= 3 && message.trim() !== '';
  return (
    <Modal
      open
      onClose={onClose}
      title="How can we help?"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="support-new" loading={send.isPending} disabled={!ready}>Send to support</Button>
        </>
      }
    >
      <form
        id="support-new"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !send.isPending) send.mutate();
        }}
      >
        <Field label="What is it about?">
          {(id) => (
            <Select id={id} value={topic} onChange={(e) => setTopic(e.target.value as SupportTopic)}>
              <option value="" disabled>Choose…</option>
              {SUPPORT_TOPIC_IDS.map((t) => <option key={t} value={t}>{SUPPORT_TOPICS[t].label}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Subject">{(id) => <Input id={id} value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} />}</Field>
        <Field label="Message" hint={topic ? SUPPORT_TOPICS[topic].hint : undefined}>
          {(id) => <Textarea id={id} className="min-h-32" value={message} maxLength={SUPPORT_MESSAGE_MAX} onChange={(e) => setMessage(e.target.value)} />}
        </Field>
        <p className="text-xs text-muted">
          Our support team will see your name, account email and this message, plus your Dayvune orders if it’s about a payment. Please never send passwords, card numbers, UPI PINs or one-time codes.
        </p>
        <ErrorNote error={send.error} />
      </form>
    </Modal>
  );
}

export default function SupportPage() {
  const me = useMe();
  const tz = useTimeZone();
  const [params, setParams] = useSearchParams();
  const caps = me.data?.capabilities;
  const list = useQuery({ queryKey: qk.support, queryFn: () => api.get<SupportRequest[]>('/support/requests'), refetchInterval: 30_000 });
  const preset = params.get('topic');
  if (!caps) return <Skeleton className="mx-auto h-64 max-w-3xl" />;
  const open = caps.support && params.get('new') === '1';

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Help & support"
        icon={<LifeBuoy className="h-6 w-6" />}
        subtitle="Ask us anything. We read every message."
        actions={
          <>
            {caps.supportTeam && (
              <Link to="/support/team" className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold hover:bg-surface-2">
                <Inbox className="h-4 w-4" /> Team inbox
              </Link>
            )}
            {caps.support && (
              <Button onClick={() => setParams({ new: '1' })}>
                <Plus className="h-4 w-4" /> New request
              </Button>
            )}
          </>
        }
      />
      <div className="space-y-4">
        <Card>
          <CardHeader title="Your requests" icon={<MessageCircle className="h-4 w-4" />} />
          {list.isLoading ? (
            <Skeleton className="h-24" />
          ) : list.isError ? (
            <ErrorNote error={list.error} />
          ) : !list.data?.length ? (
            <EmptyState
              icon={<MessageCircle className="h-6 w-6" />}
              title="No requests yet"
              text={caps.support ? 'Questions, problems, refunds or ideas: start a request and our reply will appear here.' : 'For now, please write to us by email.'}
            />
          ) : (
            <ul className="divide-y divide-border">
              {list.data.map((r) => (
                <li key={r.id}>
                  <Link to={`/support/${r.id}`} className="flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-surface-2">
                    <div className="min-w-0 flex-1">
                      <p className={r.unread ? 'truncate text-sm font-extrabold' : 'truncate text-sm font-semibold'}>{r.subject}</p>
                      <p className="truncate text-xs text-muted">#{r.ref} · {SUPPORT_TOPICS[r.topic].label} · {fmtDateTime(r.lastMessageAt, tz)}</p>
                    </div>
                    {r.unread ? <Badge tone="primary">New reply</Badge> : <StatusBadge status={r.status} />}
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <p className="px-1 text-sm text-muted">
          {SUPPORT_HOURS} {caps.support ? 'Prefer email? Write to ' : 'Write to '}
          <EmailLink /> from your account email.
        </p>
      </div>
      {open && <NewRequest initialTopic={isSupportTopic(preset) ? preset : ''} onClose={() => setParams({}, { replace: true })} />}
    </div>
  );
}
