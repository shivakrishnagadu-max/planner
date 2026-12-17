import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { AlarmClock, Bell, BellOff, Check, Pause, Pencil, Pill, Play, Plus, Repeat, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { addDays, atLocalTime, describeRule, localDate, type Reminder } from '@lp/shared';
import { api } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { fmtDateTime, useTimeZone } from '@/lib/dates';
import { Badge, Button, Card, EmptyState, ErrorNote, PageHeader, PRIORITY_TONE, Skeleton } from '@/components/ui';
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
        <AlarmClock className="h-4 w-4" /> Snooze
      </Button>
      <AnimatePresence>
        {open && (
          <motion.div role="menu" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="card absolute right-0 z-20 mt-1 w-40 p-1" onMouseLeave={() => setOpen(false)}>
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

  return (
    <motion.li layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} className={cn('card flex flex-col gap-3 p-4 sm:flex-row sm:items-center', r.status !== 'active' && 'opacity-75')}>
      <div className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-2xl', r.medicineId ? 'bg-accent/15 text-accent' : 'bg-primary-soft text-primary')}>
        {r.medicineId ? <Pill className="h-5 w-5" /> : r.status === 'paused' ? <BellOff className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn('font-semibold', r.status === 'completed' && 'line-through')}>{r.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <Badge tone={PRIORITY_TONE[r.priority]}>{r.priority}</Badge>
          {r.medicineId && <Badge tone="accent">Medicine</Badge>}
          {r.rrule && (
            <span className="inline-flex items-center gap-1">
              <Repeat className="h-3 w-3" /> {describeRule(r.rrule)}
            </span>
          )}
          {r.status === 'active' && next && (
            <span className="font-semibold text-text">
              {r.snoozedUntil ? 'Snoozed until ' : 'Next: '}
              {fmtDateTime(next, tz)}
            </span>
          )}
          {due && <span className="font-semibold text-warning">Fired {fmtDateTime(r.lastFiredAt!, tz)} — mark as done?</span>}
          {r.status === 'completed' && r.lastFiredAt && <span>Last fired {fmtDateTime(r.lastFiredAt, tz)}</span>}
        </div>
        {r.notes && <p className="mt-1 line-clamp-2 text-sm text-muted">{r.notes}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-1 sm:justify-end">
        {r.status === 'active' && (
          <>
            <SnoozeMenu onSnooze={(m, label) => act(() => api.post(`/reminders/${r.id}/snooze`, { minutes: m }), `Snoozed for ${label.toLowerCase()}`)} />
            <Button variant="soft" size="sm" onClick={() => act(() => api.post(`/reminders/${r.id}/complete`), r.rrule ? 'Done for this time ✅' : 'Reminder completed ✅')}>
              <Check className="h-4 w-4" /> Done
            </Button>
          </>
        )}
        {r.medicineId ? (
          <Link to="/health" className="rounded-lg px-3 py-1.5 text-sm font-semibold text-primary hover:bg-surface-2">
            Manage in Health
          </Link>
        ) : (
          <>
            {r.status === 'active' && (
              <Button variant="ghost" size="iconSm" aria-label="Pause" onClick={() => act(() => api.put(`/reminders/${r.id}`, { status: 'paused' }), 'Reminder paused')}>
                <Pause className="h-4 w-4" />
              </Button>
            )}
            {r.status !== 'active' && (
              <Button variant="ghost" size="sm" onClick={() => act(() => api.put(`/reminders/${r.id}`, { status: 'active' }), 'Reminder resumed')}>
                <Play className="h-4 w-4" /> Resume
              </Button>
            )}
            <Button variant="ghost" size="iconSm" aria-label="Edit" onClick={onEdit}>
              <Pencil className="h-4 w-4" />
            </Button>
            {confirm ? (
              <Button variant="danger" size="sm" onClick={() => act(() => api.del(`/reminders/${r.id}`), 'Reminder deleted')}>
                Delete?
              </Button>
            ) : (
              <Button variant="ghost" size="iconSm" aria-label="Delete" onClick={() => setConfirm(true)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </>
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

export default function RemindersPage() {
  const [params, setParams] = useSearchParams();
  const [dialog, setDialog] = useState<{ open: boolean; reminder: Reminder | null }>({ open: false, reminder: null });
  const reminders = useQuery({ queryKey: qk.reminders, queryFn: () => api.get<Reminder[]>('/reminders') });

  useEffect(() => {
    if (params.get('new') === '1') {
      setDialog({ open: true, reminder: null });
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const list = reminders.data ?? [];

  return (
    <div>
      <PageHeader
        title="Reminders"
        subtitle="Gentle nudges, right on time"
        icon={<Bell className="h-6 w-6" />}
        actions={
          <Button onClick={() => setDialog({ open: true, reminder: null })}>
            <Plus className="h-4 w-4" /> New reminder
          </Button>
        }
      />
      <ErrorNote error={reminders.error} />
      {reminders.isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon={<AlarmClock className="h-6 w-6" />}
            title="No reminders yet"
            text="Try “Take medicine at 9 PM daily” or “Drink water every 2 hours”."
            action={
              <Button onClick={() => setDialog({ open: true, reminder: null })}>
                <Plus className="h-4 w-4" /> Create a reminder
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-8">
          {GROUPS.map((g) => {
            const items = list.filter((r) => r.status === g.status);
            if (!items.length) return null;
            return (
              <section key={g.status} aria-labelledby={`grp-${g.status}`}>
                <h2 id={`grp-${g.status}`} className="mb-3 flex items-center gap-2 text-lg font-bold">
                  {g.title} <span className="stat rounded-full bg-surface-2 px-2 text-sm text-muted">{items.length}</span>
                </h2>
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
    </div>
  );
}
