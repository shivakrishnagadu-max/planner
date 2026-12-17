import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Bell, CalendarDays, ChevronLeft, ChevronRight, Clock, Sparkles, Sun, Trash2, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { dayRangeUtc, type EventOccurrence, type PlanProposal, type Reminder, type Task } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate, useMe } from '@/hooks/useMe';
import { addDays, atLocalTime, fmtDate, fmtDuration, fmtTime, useTimeZone, useToday } from '@/lib/dates';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorNote, Modal, PageHeader, PRIORITY_TONE, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';

interface Block {
  key: string;
  title: string;
  start: Date;
  end: Date;
  kind: 'event' | 'task' | 'reminder';
  sub?: string;
}

const HOUR_PX = 64;

function PlanDialog({ date, open, onClose }: { date: string; open: boolean; onClose: () => void }) {
  const tz = useTimeZone();
  const invalidate = useInvalidate();
  const [items, setItems] = useState<PlanProposal['items']>([]);
  const plan = useMutation({
    mutationFn: () => api.post<PlanProposal>('/assistant/plan-day', { date }),
    onSuccess: (p) => setItems(p.items),
  });
  const apply = useMutation({
    mutationFn: () => api.post<{ saved: number }>('/assistant/plan-day/apply', { date, items: items.map(({ taskId, start, end }) => ({ taskId, start, end })) }),
    onSuccess: (r) => {
      toast.success(`Scheduled ${r.saved} task${r.saved === 1 ? '' : 's'} — have a great day! ☀️`);
      invalidate(['tasks'], ['events']);
      onClose();
    },
    onError: (e) => toast.error((e as Error).message),
  });
  useEffect(() => {
    if (open) plan.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, date]);

  const p = plan.data;
  const merged = useMemo(
    () =>
      [
        ...(p?.fixed ?? []).map((f) => ({ ...f, type: f.kind as 'event' | 'reminder', id: `${f.kind}${f.start}${f.title}` })),
        ...items.map((i) => ({ title: i.title, start: i.start, end: i.end, type: 'task' as const, id: i.taskId })),
      ].sort((a, b) => a.start.localeCompare(b.start)),
    [p, items],
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={`Plan My Day · ${fmtDate(date, { weekday: 'long', day: 'numeric', month: 'short' })}`}
      footer={
        <>
          <Button variant="outline" onClick={() => plan.mutate()} loading={plan.isPending}>
            <Wand2 className="h-4 w-4" /> Re-plan
          </Button>
          <Button variant="gradient" onClick={() => apply.mutate()} disabled={!items.length} loading={apply.isPending}>
            Approve & save schedule
          </Button>
        </>
      }
    >
      {plan.isPending && (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
        </div>
      )}
      <ErrorNote error={plan.error} />
      {p && !plan.isPending && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone="primary">{p.generator === 'ai' ? 'AI-ordered' : 'Smart scheduler'}</Badge>
            <span className="text-muted">Free time left: {fmtDuration(p.freeMinutes)}</span>
          </div>
          {p.notes && <p className="rounded-xl bg-primary-soft px-3 py-2 text-sm">{p.notes}</p>}
          <p className="text-xs text-muted">This is a proposal. Your calendar events stay exactly as they are — only tasks get a time slot, and only after you approve.</p>
          <ol className="relative space-y-2 border-l-2 border-border pl-4">
            {merged.map((m) => (
              <li key={m.id} className="relative">
                <span className={cn('absolute -left-[23px] top-3 h-3 w-3 rounded-full ring-4 ring-bg', m.type === 'task' ? 'bg-primary' : m.type === 'event' ? 'bg-c2' : 'bg-c3')} />
                <div className={cn('flex items-center gap-3 rounded-xl px-3 py-2.5', m.type === 'task' ? 'border border-primary/30 bg-primary-soft' : 'bg-surface-2')}>
                  <span className="stat w-28 shrink-0 text-xs font-semibold text-muted">
                    {fmtTime(m.start, tz)}
                    {m.type !== 'reminder' && ` – ${fmtTime(m.end, tz)}`}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{m.title}</span>
                  <Badge tone={m.type === 'task' ? 'primary' : 'default'}>{m.type === 'task' ? 'new slot' : m.type}</Badge>
                  {m.type === 'task' && (
                    <Button variant="ghost" size="iconSm" aria-label={`Remove ${m.title} from plan`} onClick={() => setItems((xs) => xs.filter((x) => x.taskId !== m.id))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {p.unscheduled.length > 0 && (
            <div>
              <p className="mb-1 text-sm font-semibold">Didn't fit today</p>
              <ul className="space-y-1 text-sm text-muted">
                {p.unscheduled.map((u) => (
                  <li key={u.taskId}>• {u.title} — {u.reason}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export default function MyDayPage() {
  const tz = useTimeZone();
  const today = useToday();
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? today;
  const [planOpen, setPlanOpen] = useState(params.get('plan') === '1');
  const invalidate = useInvalidate();

  useEffect(() => {
    if (params.get('plan') === '1') {
      setPlanOpen(true);
      params.delete('plan');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const events = useQuery({ queryKey: qk.events(date, date), queryFn: () => api.get<EventOccurrence[]>(`/calendar/events${qs({ from: date, to: date })}`) });
  const tasks = useQuery({ queryKey: qk.tasks({ date }), queryFn: () => api.get<Task[]>(`/tasks${qs({ date, status: 'all' })}`) });
  const reminders = useQuery({ queryKey: qk.reminders, queryFn: () => api.get<Reminder[]>('/reminders?status=active') });

  const prefs = me.data?.preferences;
  const startHour = Number((prefs?.dayStart ?? '07:00').slice(0, 2));
  const endHour = Math.min(24, Number((prefs?.dayEnd ?? '22:00').slice(0, 2)) + 1);
  const { start: dayStart, end: dayEnd } = dayRangeUtc(date, tz);

  const blocks: Block[] = useMemo(() => {
    const b: Block[] = [];
    for (const e of events.data ?? []) if (!e.allDay) b.push({ key: `e${e.id}${e.occurrenceStart}`, title: e.title, start: new Date(e.occurrenceStart), end: new Date(e.occurrenceEnd), kind: 'event', sub: e.location ?? undefined });
    for (const t of tasks.data ?? [])
      if (t.scheduledStart && t.status === 'pending') {
        const s = new Date(t.scheduledStart);
        if (s >= dayStart && s < dayEnd) b.push({ key: `t${t.id}`, title: t.title, start: s, end: new Date(s.getTime() + (t.estimateMinutes ?? 30) * 60_000), kind: 'task', sub: t.priority });
      }
    for (const r of reminders.data ?? []) {
      const at = r.snoozedUntil ?? r.nextFireAt;
      if (at && new Date(at) >= dayStart && new Date(at) < dayEnd) b.push({ key: `r${r.id}`, title: r.title, start: new Date(at), end: new Date(new Date(at).getTime() + 15 * 60_000), kind: 'reminder' });
    }
    return b;
  }, [events.data, tasks.data, reminders.data, dayStart, dayEnd]);

  const gridStart = atLocalTime(date, `${String(startHour).padStart(2, '0')}:00`, tz).getTime();
  const top = (d: Date) => ((d.getTime() - gridStart) / 3600_000) * HOUR_PX;
  const allDay = (events.data ?? []).filter((e) => e.allDay);
  const unscheduled = (tasks.data ?? []).filter((t) => t.status === 'pending' && !t.scheduledStart);
  const nowTop = date === today ? top(new Date()) : -1;

  const unschedule = async (id: string) => {
    await api.put(`/tasks/${id.slice(1)}`, { scheduledStart: null });
    invalidate(['tasks']);
  };

  return (
    <div>
      <PageHeader
        title="My Day"
        icon={<Sun className="h-6 w-6" />}
        subtitle={fmtDate(date)}
        actions={
          <>
            <Button variant="outline" size="icon" aria-label="Previous day" onClick={() => setParams({ date: addDays(date, -1) })}><ChevronLeft className="h-4 w-4" /></Button>
            <Button variant="outline" onClick={() => setParams({})}>Today</Button>
            <Button variant="outline" size="icon" aria-label="Next day" onClick={() => setParams({ date: addDays(date, 1) })}><ChevronRight className="h-4 w-4" /></Button>
            <Button variant="gradient" onClick={() => setPlanOpen(true)} disabled={date < today}><Sparkles className="h-4 w-4" /> Plan my day</Button>
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card className="p-0">
          {allDay.length > 0 && (
            <div className="flex flex-wrap gap-2 border-b border-border px-4 py-3">
              {allDay.map((e) => <Badge key={e.id} tone="accent">{e.kind === 'birthday' ? '🎂 ' : ''}{e.title}</Badge>)}
            </div>
          )}
          {events.isLoading || tasks.isLoading ? (
            <div className="space-y-2 p-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
          ) : (
            <div className="scroll-thin relative max-h-[70vh] overflow-y-auto">
              <div className="relative ml-16 mr-3" style={{ height: (endHour - startHour) * HOUR_PX }}>
                {Array.from({ length: endHour - startHour }).map((_, i) => (
                  <div key={i} className="absolute inset-x-0 border-t border-border/70" style={{ top: i * HOUR_PX }}>
                    <span className="stat absolute -left-14 -top-2.5 w-12 text-right text-[11px] text-muted">{fmtTime(new Date(gridStart + i * 3600_000), tz)}</span>
                  </div>
                ))}
                {nowTop >= 0 && nowTop <= (endHour - startHour) * HOUR_PX && (
                  <div className="absolute inset-x-0 z-10 border-t-2 border-danger" style={{ top: nowTop }}>
                    <span className="absolute -left-1.5 -top-1.5 h-3 w-3 rounded-full bg-danger" />
                  </div>
                )}
                {blocks.map((b, i) => (
                  <motion.div
                    key={b.key}
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.03 }}
                    className={cn(
                      'absolute left-1 right-1 overflow-hidden rounded-xl border px-3 py-1.5 text-xs shadow-sm',
                      b.kind === 'event' && 'border-transparent bg-c1/20',
                      b.kind === 'task' && 'border-primary/40 bg-primary-soft',
                      b.kind === 'reminder' && 'border-dashed border-c3 bg-surface',
                    )}
                    style={{ top: Math.max(0, top(b.start)), height: Math.max(26, top(b.end) - top(b.start) - 2) }}
                  >
                    <div className="flex items-center gap-1.5">
                      {b.kind === 'event' ? <CalendarDays className="h-3 w-3" /> : b.kind === 'task' ? <Clock className="h-3 w-3 text-primary" /> : <Bell className="h-3 w-3" />}
                      <span className="truncate font-semibold">{b.title}</span>
                      <span className="ml-auto shrink-0 text-muted">{fmtTime(b.start, tz)}</span>
                      {b.kind === 'task' && (
                        <button onClick={() => unschedule(b.key)} className="cursor-pointer text-muted hover:text-danger" aria-label={`Unschedule ${b.title}`}>×</button>
                      )}
                    </div>
                    {b.sub && <p className="truncate text-muted">{b.sub}</p>}
                  </motion.div>
                ))}
              </div>
            </div>
          )}
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Not yet scheduled" icon={<Clock className="h-4 w-4" />} subtitle={`${unscheduled.length} pending`} />
            {unscheduled.length === 0 ? (
              <EmptyState icon={<Sun className="h-6 w-6" />} title="Everything has a time" />
            ) : (
              <ul className="space-y-2">
                {unscheduled.slice(0, 12).map((t) => (
                  <li key={t.id} className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate font-medium">{t.title}</span>
                    <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge>
                    <span className="text-xs text-muted">{fmtDuration(t.estimateMinutes ?? 30)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Button className="mt-3 w-full" variant="soft" onClick={() => setPlanOpen(true)} disabled={date < today}><Wand2 className="h-4 w-4" /> Fit them into my day</Button>
          </Card>
        </div>
      </div>
      <PlanDialog date={date} open={planOpen} onClose={() => setPlanOpen(false)} />
    </div>
  );
}
