import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { WhatsAppLink, WhatsAppSettingsInput, WhatsAppStatus } from '@lp/shared';
import { api } from '@/lib/api';
import { Button, Card, CardHeader, Field, Input, Switch } from '@/components/ui';

const KEY = ['whatsapp'] as const;

export function WhatsAppCard({ embedded = false }: { embedded?: boolean } = {}) {
  const qc = useQueryClient();
  const [link, setLink] = useState<WhatsAppLink | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const status = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<WhatsAppStatus>('/whatsapp'),
    // While the code is waiting to be sent, notice the connection without a reload.
    refetchInterval: (q) => (link && !q.state.data?.connected && new Date(link.expiresAt) > new Date() ? 3000 : false),
  });
  const preview = useQuery({
    queryKey: [...KEY, 'preview'],
    queryFn: () => api.get<{ text: string }>('/whatsapp/preview'),
    enabled: showPreview,
    staleTime: 0,
  });

  const onError = (e: unknown) => toast.error((e as Error).message);
  const connect = useMutation({ mutationFn: () => api.post<WhatsAppLink>('/whatsapp/link', {}), onSuccess: setLink, onError });
  const update = useMutation({
    mutationFn: (input: WhatsAppSettingsInput) => api.put<WhatsAppStatus>('/whatsapp', input),
    onSuccess: (s) => {
      qc.setQueryData(KEY, s);
      toast.success('Saved');
    },
    onError,
  });
  const disconnect = useMutation({
    mutationFn: () => api.del('/whatsapp'),
    onSuccess: async () => {
      setLink(null);
      await qc.invalidateQueries({ queryKey: KEY });
      toast.success('WhatsApp disconnected');
    },
    onError,
  });

  const s = status.data;
  const content = (
    <div id="whatsapp">
      <CardHeader
        title="Good morning on WhatsApp"
        icon={<MessageCircle className="h-4 w-4" />}
        subtitle="A short motivation, today's calendar, to-dos and reminders, once a day"
      />
      {status.isLoading ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : !s ? (
        <p className="text-sm text-muted">Could not load your WhatsApp settings right now.</p>
      ) : (
        <div className="space-y-4">
          {!s.configured ? (
            <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">WhatsApp messages are being set up and will be available here shortly.</p>
          ) : !s.entitled ? (
            <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">Included with every paid plan. Upgrade above to turn it on.</p>
          ) : !s.consented ? (
            <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
              {s.connected ? 'Messages are stopped because you withdrew your consent. Your number is kept until you disconnect. ' : ''}
              To get these messages, turn on “WhatsApp reminders” under Privacy choices above.
            </p>
          ) : null}

          {s.connected ? (
            <>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold">Send my good morning</p>
                  <p className="text-xs text-muted">{s.phoneHint ? `To WhatsApp ${s.phoneHint}` : 'To your connected WhatsApp'}</p>
                </div>
                <Switch label="Send my good morning" checked={s.enabled && s.consented} onChange={(enabled) => update.mutate({ enabled })} />
              </div>
              <Field label="Send it at" hint="In your time zone">
                {(id) => (
                  <Input
                    key={s.sendAt}
                    id={id}
                    type="time"
                    defaultValue={s.sendAt}
                    onBlur={(e) => e.target.value && e.target.value !== s.sendAt && update.mutate({ sendAt: e.target.value })}
                  />
                )}
              </Field>
              {s.lastDelivery?.status === 'failed' && (
                <p className="text-xs text-danger">The message for {s.lastDelivery.date} could not be delivered. We'll try again tomorrow.</p>
              )}
            </>
          ) : (
            s.configured &&
            s.entitled &&
            s.consented &&
            (link ? (
              <div className="space-y-2">
                <p className="text-sm">WhatsApp opens with a message ready. Press send there to connect; the code works for 15 minutes.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary"
                  >
                    <MessageCircle className="h-4 w-4" /> Open WhatsApp
                  </a>
                  <Button variant="ghost" size="sm" loading={connect.isPending} onClick={() => connect.mutate()}>
                    Get a new code
                  </Button>
                </div>
              </div>
            ) : (
              <Button loading={connect.isPending} onClick={() => connect.mutate()}>
                Connect WhatsApp
              </Button>
            ))
          )}

          {showPreview && (
            <p className="whitespace-pre-wrap rounded-xl bg-surface-2 px-3 py-3 text-sm">
              {preview.isError ? 'Could not load the preview.' : (preview.data?.text ?? 'Loading…')}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowPreview((v) => !v)}>
              {showPreview ? 'Hide preview' : "Preview today's message"}
            </Button>
            {s.connected && (
              <Button variant="ghost" size="sm" loading={disconnect.isPending} onClick={() => disconnect.mutate()}>
                Disconnect
              </Button>
            )}
          </div>
          <p className="text-xs text-muted">Event, task and reminder titles are sent through WhatsApp (Meta). Medicine names are left out. Reply STOP any time to turn it off. To turn it back on, reply START in the same WhatsApp chat, or turn “Send my good morning” back on above.</p>
        </div>
      )}
    </div>
  );
  return embedded ? content : <Card>{content}</Card>;
}
