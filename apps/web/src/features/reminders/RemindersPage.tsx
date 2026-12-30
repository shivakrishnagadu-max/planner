import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { AlarmClock, Bell, BellOff, Check, Pause, Pencil, Pill, Play, Plus, Repeat, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { addDays, atLocalTime, describeRule, localDate, type Reminder } from '@lp/shared';
import { api } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { fmtDateTime, fmtTime, useTimeZone } from '@/lib/dates';
import { Badge, Button, ErrorNote, PRIORITY_TONE, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { ReminderDialog } from './ReminderDialog';

function SnoozeMenu({ onSnooze }: { onSnooze: (minutes: number, label: string) => void }) {
  const tz = useTimeZone();
  const [open, setOpen] = useState(false);
  const tomorrow9 = () => Math.max(1, Math.round((atLocalTime(addDays(localDate(new Date(), tz), 1), '09:00', tz).getTime() - Date.now()) / 60_000));
  const options = [
    { label: '10 minutes', minutes: () => 10 },
    { label: '1 hour', minutes: () => 60 },
    { label: 'Tomorrow 9 AM', minutes: tomorrow9 },
  ];
  return (
    <div className="relative">
      <Button variant="ghost" size="sm" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <AlarmClock className="h-3.5 w-3.5" /> Snooze
      </Button>
      <AnimatePresence>
        {open && (
          <motion.div role="menu" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="card absolute left-0 z-20 mt-1 w-40 max-w-[calc(100vw-2rem)] p-1" onMouseLeave={() => setOpen(false)}>
            {options.map((o) => (
              <button
                key={o.label}
                role="menuitem"
                className="block w-full cursor-pointer rounded-lg px-3 py-1.5 text-left text-sm hover:bg-surface-2"
                onClick={() => {
                  setOpen(false);
                  onSnooze(o.minutes(), o.label);
                }}
              >
                {o.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ReminderCard({ r, onEdit }: { r: Reminder; onEdit: () => void }) {
  const tz = useTimeZone();
  const invalidate = useInvalidate();
  const [confirm, setConfirm] = useState(false);
  const next = r.snoozedUntil ?? r.nextFireAt;
  const due = r.status === 'active' && !next && r.lastFiredAt;

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      invalidate(['reminders'], ['notifications']);
      toast.success(msg);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const today = localDate(new Date(), tz);
  const when = (iso: string) => {
    const d = localDate(new Date(iso), tz);
    const t = fmtTime(iso, tz);
    return d === today ? `Today, ${t}` : d === addDays(today, 1) ? `Tomorrow, ${t}` : fmtDateTime(iso, tz);
  };

  // Stacked layout so it reads well in a narrow column: title, one line of timing, then actions.
  return (
    <motion.li layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} className={cn('card p-3', r.status !== 'active' && 'opacity-75')}>
      <div className="flex items-start gap-2.5">
        <span className={cn('mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl', r.medicineId ? 'bg-accent/15 text-accent' : 'bg-primary-soft text-primary')}>
          {r.medicineId ? <Pill className="h-4 w-4" /> : r.status === 'paused' ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn('line-clamp-2 font-semibold leading-snug', r.status === 'completed' && 'line-through')} title={r.title}>
            {r.title}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
            {r.status === 'active' && next && (
              <span className={cn('font-semibold', r.snoozedUntil ? 'text-warning' : 'text-text')}>
                {r.snoozedUntil ? 'Snoozed · ' : ''}
                {when(next)}
              </span>
            )}
            {r.status === 'paused' && <span className="font-semibold">Paused</span>}
            {r.rrule && (
              <span className="inline-flex items-center gap-1">
                <Repeat className="h-3 w-3" /> {describeRule(r.rrule)}
              </span>
            )}
            {(r.priority === 'high' || r.priority === 'urgent') && <Badge tone={PRIORITY_TONE[r.priority]}>{r.priority}</Badge>}
          </p>
          {due && <p className="mt-0.5 text-xs font-semibold text-warning">Went off {when(r.lastFiredAt!)} — done?</p>}
          {r.notes && <p className="mt-1 line-clamp-1 text-xs text-muted">{r.notes}</p>}
        </div>
        {!r.medicineId && (
          <span className="flex shrink-0">
            <Button variant="ghost" size="iconSm" aria-label={`Edit ${r.title}`} onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            {confirm ? (
              <Button variant="danger" size="sm" onClick={() => act(() => api.del(`/reminders/${r.id}`), 'Reminder deleted')}>
                Delete?
              </Button>
            ) : (
              <Button variant="ghost" size="iconSm" aria-label={`Delete ${r.title}`} onClick={() => setConfirm(true)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1 pl-10">
        {r.status === 'active' && (
          <>
            <Button variant="soft" size="sm" onClick={() => act(() => api.post(`/reminders/${r.id}/complete`), r.rrule ? 'Done for this time' : 'Reminder done')}>
              <Check className="h-3.5 w-3.5" /> Done
            </Button>
            <SnoozeMenu onSnooze={(m, label) => act(() => api.post(`/reminders/${r.id}/snooze`, { minutes: m }), `Snoozed for ${label.toLowerCase()}`)} />
          </>
        )}
        {r.medicineId ? (
          <Link to="/track" className="rounded-lg px-2 py-1 text-xs font-semibold text-primary hover:bg-surface-2">
            Manage in Track
          </Link>
        ) : r.status === 'active' ? (
          <Button variant="ghost" size="sm" onClick={() => act(() => api.put(`/reminders/${r.id}`, { status: 'paused' }), 'Reminder paused')}>
            <Pause className="h-3.5 w-3.5" /> Pause
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => act(() => api.put(`/reminders/${r.id}`, { status: 'active' }), 'Reminder resumed')}>
            <Play className="h-3.5 w-3.5" /> Resume
          </Button>
        )}
      </div>
    </motion.li>
  );
}

const GROUPS: { status: Reminder['status']; title: string }[] = [
  { status: 'active', title: 'Active' },
  { status: 'paused', title: 'Paused' },
  { status: 'completed', title: 'Completed' },
];

/**
 * Standalone reminders (repeating nudges, bills, birthdays) shown under Plan → Tasks. A task's own
 * "remind me" lives on the task, and medicine reminders are managed in Track, so neither shows here.
 */
export function RemindersSection() {
  const [params, setParams] = useSearchParams();
  const [dialog, setDialog] = useState<{ open: boolean; reminder: Reminder | null }>({ open: false, reminder: null });
  const reminders = useQuery({ queryKey: qk.reminders, queryFn: () => api.get<Reminder[]>('/reminders') });

  useEffect(() => {
    if (params.get('newReminder') === '1') {
      setDialog({ open: true, reminder: null });
      const next = new URLSearchParams(params);
      next.delete('newReminder');
      setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const list = (reminders.data ?? []).filter((r) => {
    const x = r as Reminder & { taskId?: string | null; medicineId?: string | null };
    return !x.taskId && !x.medicineId && r.status !== 'completed';
  });

  return (
    <section aria-labelledby="reminders-heading">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="reminders-heading" className="flex items-center gap-2 text-lg font-bold">
          <Bell className="h-5 w-5 text-primary" /> Reminders
        </h2>
        <Button size="sm" variant="outline" onClick={() => setDialog({ open: true, reminder: null })}>
          <Plus className="h-4 w-4" /> Reminder
        </Button>
      </div>
      <ErrorNote error={reminders.error} />
      {reminders.isLoading ? (
        <Skeleton className="h-20" />
      ) : list.length === 0 ? (
        <p className="text-sm text-muted">No repeating reminders. For a one-off, switch on “Remind me” on a task — or ask the assistant: “Drink water every 2 hours”.</p>
      ) : (
        <div className="space-y-6">
          {GROUPS.filter((g) => g.status !== 'completed').map((g) => {
            const items = list.filter((r) => r.status === g.status);
            if (!items.length) return null;
            return (
              <section key={g.status} aria-labelledby={`grp-${g.status}`}>
                {g.status !== 'active' && (
                  <h3 id={`grp-${g.status}`} className="mb-2 text-sm font-semibold text-muted">
                    {g.title}
                  </h3>
                )}
                <ul className="space-y-3">
                  <AnimatePresence initial={false}>
                    {items.map((r) => (
                      <ReminderCard key={r.id} r={r} onEdit={() => setDialog({ open: true, reminder: r })} />
                    ))}
                  </AnimatePresence>
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <ReminderDialog open={dialog.open} reminder={dialog.reminder} onClose={() => setDialog({ open: false, reminder: null })} />
    </section>
  );
}
