import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Send } from 'lucide-react';
import { SUPPORT_EMAIL, SUPPORT_MESSAGE_MAX, type SupportMessage, type SupportStatus } from '@lp/shared';
import { Badge, Button, ErrorNote, Field, Textarea } from '@/components/ui';
import { fmtDateTime, useTimeZone } from '@/lib/dates';
import { cn } from '@/lib/cn';

export const SUPPORT_HOURS = 'We usually reply within 2 business days (Monday to Saturday, 10am–6pm IST).';

export function EmailLink() {
  return (
    <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-primary hover:underline">
      {SUPPORT_EMAIL}
    </a>
  );
}

const USER_STATUS = {
  waiting: { label: 'Waiting for team reply', tone: 'warning' },
  answered: { label: 'Answered', tone: 'success' },
  closed: { label: 'Closed', tone: 'default' },
} as const;
const TEAM_STATUS = { ...USER_STATUS, waiting: { label: 'Needs a reply', tone: 'warning' } } as const;

export function StatusBadge({ status, team }: { status: SupportStatus; team?: boolean }) {
  const s = (team ? TEAM_STATUS : USER_STATUS)[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

/** The conversation. `me` is the side whose messages sit on the right. */
export function Messages({ messages, me, otherName }: { messages: SupportMessage[]; me: 'user' | 'team'; otherName: string }) {
  const tz = useTimeZone();
  const end = useRef<HTMLLIElement>(null);
  const count = useRef(messages.length);
  // Follow new messages, but don't jump when the page first opens.
  useEffect(() => {
    if (messages.length > count.current) end.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    count.current = messages.length;
  }, [messages.length]);
  return (
    <ol aria-label="Conversation" className="space-y-3">
      {messages.map((m, i) => {
        const mine = m.sender === me;
        return (
          <li key={m.id} ref={i === messages.length - 1 ? end : undefined} className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}>
            <div className={cn('max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm', mine ? 'bg-primary-soft' : 'border border-border bg-surface-2')}>{m.body}</div>
            <p className="mt-1 text-[11px] text-muted">
              {mine ? 'You' : otherName} · {fmtDateTime(m.createdAt, tz)}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

export function ReplyBox({ label, onSend, pending, error, hint, extra }: { label: string; onSend: (message: string) => Promise<unknown>; pending: boolean; error: unknown; hint?: string; extra?: ReactNode }) {
  const [text, setText] = useState('');
  return (
    <form
      className="mt-5 space-y-3 border-t border-border pt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await onSend(text.trim());
          setText('');
        } catch {
          /* shown below; the text stays so nothing is lost */
        }
      }}
    >
      <Field label={label} hint={hint}>
        {(id) => <Textarea id={id} value={text} maxLength={SUPPORT_MESSAGE_MAX} onChange={(e) => setText(e.target.value)} />}
      </Field>
      <ErrorNote error={error} />
      {/* Left on phones, where the floating assistant button sits bottom right. */}
      <div className="flex flex-wrap gap-2 sm:justify-end">
        {extra}
        <Button type="submit" loading={pending} disabled={!text.trim()}>
          <Send className="h-4 w-4" /> Send
        </Button>
      </div>
    </form>
  );
}
