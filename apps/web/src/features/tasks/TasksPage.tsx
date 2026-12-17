import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, CheckSquare, ChevronLeft, ChevronRight, Circle, Clock, Hourglass, Plus, Search, Star } from 'lucide-react';
import { toast } from 'sonner';
import type { Task } from '@lp/shared';
import { api, qs, type Envelope } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { addDays, fmtDate, fmtDateTime, fmtDuration, fmtTime, useTimeZone, useToday } from '@/lib/dates';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorNote, Input, PageHeader, PRIORITY_TONE, ProgressRing, Select, Skeleton, Tabs } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useDebounced } from '../calendar/utils';
import { TaskDialog, TASK_CATEGORIES } from './TaskDialog';
import { DayTimeline } from './DayTimeline';

type Status = 'pending' | 'completed' | 'all';

interface Stats {
  date: string;
  completed: number;
  pending: number;
  scheduledMinutes: number;
  freeMinutes: number;
  freeSlots: { start: string; end: string }[];
}

function TaskRow({ task, onToggle, onOpen }: { task: Task; onToggle: () => void; onOpen: () => void }) {
  const tz = useTimeZone();
  const done = task.status === 'completed';
  const overdue = !done && task.dueAt && new Date(task.dueAt) < new Date();
  return (
    <motion.li layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -20 }} className="flex items-start gap-3 rounded-2xl border border-border bg-surface px-3 py-3 transition hover:border-primary/50">
      <button onClick={onToggle} className="mt-0.5 shrink-0 cursor-pointer text-primary" aria-label={done ? `Mark “${task.title}” as pending` : `Complete “${task.title}”`}>
        {done ? <CheckCircle2 className="h-6 w-6 text-success" /> : <Circle className="h-6 w-6" />}
      </button>
      <button onClick={onOpen} className="min-w-0 flex-1 cursor-pointer text-left">
        <p className={cn('font-semibold', done && 'text-muted line-through')}>
          {task.isTopPriority && <Star className="mr-1 inline h-4 w-4 fill-accent-2 text-accent-2" aria-label="Top priority" />}
          {task.title}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <Badge tone={PRIORITY_TONE[task.priority]}>{task.priority}</Badge>
          <Badge className="capitalize">{task.category}</Badge>
          {task.dueAt && (
            <span className={cn('inline-flex items-center gap-1', overdue && 'font-semibold text-danger')}>
              <Clock className="h-3 w-3" /> {overdue ? 'Overdue · ' : 'Due '}
              {fmtDateTime(task.dueAt, tz)}
            </span>
          )}
          {task.estimateMinutes && (
            <span className="inline-flex items-center gap-1">
              <Hourglass className="h-3 w-3" /> {fmtDuration(task.estimateMinutes)}
            </span>
          )}
          {task.scheduledStart && <span className="text-primary">Scheduled {fmtDateTime(task.scheduledStart, tz)}</span>}
        </div>
      </button>
    </motion.li>
  );
}

export default function TasksPage() {
  const tz = useTimeZone();
  const today = useToday();
  const invalidate = useInvalidate();
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState<Status>('pending');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [date, setDate] = useState(today);
  const [dialog, setDialog] = useState<{ open: boolean; task: Task | null }>({ open: false, task: null });
  const q = useDebounced(search.trim(), 300);

  useEffect(() => {
    if (params.get('new') === '1') {
      setDialog({ open: true, task: null });
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
    const id = params.get('task');
    if (id) {
      api
        .get<Task[]>('/tasks?status=all&pageSize=200')
        .then((all) => {
          const t = all.find((x) => x.id === id);
          if (t) setDialog({ open: true, task: t });
        })
        .catch(() => undefined);
      const next = new URLSearchParams(params);
      next.delete('task');
      setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const listParams = { status, category: category || undefined, q: q || undefined, pageSize: 200 };
  const tasks = useQuery({
    queryKey: qk.tasks({ ...listParams, scope: 'list-envelope' }),
    queryFn: () => api.getEnvelope<Task[]>(`/tasks${qs(listParams)}`),
    placeholderData: (prev) => prev,
  });
  const pending = useQuery({
    queryKey: qk.tasks({ status: 'pending', pageSize: 200, scope: 'pending-array' }),
    queryFn: () => api.get<Task[]>(`/tasks${qs({ status: 'pending', pageSize: 200 })}`),
  });
  const stats = useQuery({ queryKey: qk.taskStats(date), queryFn: () => api.get<Stats>(`/tasks/stats?date=${date}`) });

  const toggle = async (t: Task) => {
    const next = t.status === 'completed' ? 'pending' : 'completed';
    try {
      await api.put(`/tasks/${t.id}`, { status: next });
      invalidate(['tasks']);
      if (next === 'completed') toast.success(`Nice work! “${t.title}” done 🎉`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const items = (tasks.data as Envelope<Task[]> | undefined)?.data ?? [];
  const total = (tasks.data as Envelope<Task[]> | undefined)?.meta?.total ?? items.length;
  const s = stats.data;
  const doneRatio = s && s.completed + s.pending > 0 ? s.completed / (s.completed + s.pending) : 0;

  return (
    <div>
      <PageHeader
        title="Tasks"
        subtitle="Plan, prioritise and tick things off"
        icon={<CheckSquare className="h-6 w-6" />}
        actions={
          <Button onClick={() => setDialog({ open: true, task: null })}>
            <Plus className="h-4 w-4" /> New task
          </Button>
        }
      />

      <div className="mb-6 grid gap-4 md:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader
            title={date === today ? "Today's progress" : fmtDate(date)}
            subtitle="Completion and free time"
            action={
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="iconSm" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-8 w-36" aria-label="Choose date" />
                <Button variant="ghost" size="iconSm" onClick={() => setDate(addDays(date, 1))} aria-label="Next day">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            }
          />
          {stats.isLoading || !s ? (
            <Skeleton className="h-28" />
          ) : (
            <div className="flex flex-wrap items-center gap-6">
              <ProgressRing value={doneRatio} size={104}>
                <div>
                  <p className="stat text-2xl font-bold">{Math.round(doneRatio * 100)}%</p>
                  <p className="text-[10px] text-muted">done</p>
                </div>
              </ProgressRing>
              <dl className="grid flex-1 grid-cols-3 gap-3 text-center">
                <div className="rounded-xl bg-surface-2 p-3">
                  <dt className="text-xs text-muted">Completed</dt>
                  <dd className="stat text-2xl font-bold text-success">{s.completed}</dd>
                </div>
                <div className="rounded-xl bg-surface-2 p-3">
                  <dt className="text-xs text-muted">Pending</dt>
                  <dd className="stat text-2xl font-bold text-accent">{s.pending}</dd>
                </div>
                <div className="rounded-xl bg-surface-2 p-3">
                  <dt className="text-xs text-muted">Free time</dt>
                  <dd className="stat text-2xl font-bold text-primary">{fmtDuration(s.freeMinutes)}</dd>
                </div>
              </dl>
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="Free slots" subtitle="Gaps between events and scheduled tasks" />
          {s?.freeSlots.length ? (
            <ul className="flex flex-wrap gap-2">
              {s.freeSlots.map((f) => (
                <li key={f.start} className="rounded-xl bg-success/10 px-3 py-1.5 text-sm font-semibold text-success">
                  {fmtTime(f.start, tz)} – {fmtTime(f.end, tz)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{stats.isLoading ? 'Calculating…' : 'No free slots left in this day.'}</p>
          )}
        </Card>
      </div>

      <div className="mb-6">
        <DayTimeline date={date} pending={pending.data ?? []} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Tabs<Status>
          value={status}
          onChange={setStatus}
          options={[
            { value: 'pending', label: 'Pending' },
            { value: 'completed', label: 'Completed' },
            { value: 'all', label: 'All' },
          ]}
        />
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tasks…" className="pl-9" aria-label="Search tasks" />
        </div>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-auto" aria-label="Filter by category">
          <option value="">All categories</option>
          {TASK_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c[0]!.toUpperCase() + c.slice(1)}
            </option>
          ))}
        </Select>
        <span className="ml-auto text-sm text-muted">{total} task{total === 1 ? '' : 's'}</span>
      </div>

      <ErrorNote error={tasks.error} />
      {tasks.isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CheckSquare className="h-6 w-6" />}
            title={status === 'completed' ? 'Nothing completed yet' : q ? 'No matching tasks' : 'All clear!'}
            text={status === 'pending' && !q ? 'Add a task and it will show up here and in Plan My Day.' : undefined}
            action={
              <Button onClick={() => setDialog({ open: true, task: null })}>
                <Plus className="h-4 w-4" /> Add a task
              </Button>
            }
          />
        </Card>
      ) : (
        <ul className="space-y-2">
          <AnimatePresence initial={false}>
            {items.map((t) => (
              <TaskRow key={t.id} task={t} onToggle={() => toggle(t)} onOpen={() => setDialog({ open: true, task: t })} />
            ))}
          </AnimatePresence>
        </ul>
      )}

      <TaskDialog open={dialog.open} task={dialog.task} onClose={() => setDialog({ open: false, task: null })} />
    </div>
  );
}
