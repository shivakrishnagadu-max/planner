import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, CheckCircle2, CheckSquare, Circle, Plus, Search, Star, Sun, Target } from 'lucide-react';
import { toast } from 'sonner';
import { MAX_MUST_DO, localDate, type Task } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate, useMe } from '@/hooks/useMe';
import { useTimeZone, useToday } from '@/lib/dates';
import { fmtDue } from './WhenPicker';
import { Button, Card, EmptyState, ErrorNote, Input, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useDebounced } from '../calendar/utils';
import { RemindersSection } from '../reminders/RemindersPage';
import { TaskDialog } from './TaskDialog';
import { ShrinkSheet, shrinkableTask } from '../atomic/ShrinkSheet';
import { FullTask, ShrinkPill, TaskMenu, useFinishTask, wantsShrink } from '../atomic/taskActions';
import { DoneGarden, FrogHero, FrogHint } from './TaskVisuals';

export function TaskRow({ task, onOpen, compact }: { task: Task; onOpen: () => void; compact?: boolean }) {
  const tz = useTimeZone();
  const today = useToday();
  const dayEnd = useMe().data?.preferences.dayEnd ?? '22:00';
  const invalidate = useInvalidate();
  const done = task.status === 'completed';
  const { finish, refresh } = useFinishTask();
  const [shrink, setShrink] = useState(false);
  const overdue = !done && task.dueAt && new Date(task.dueAt) < new Date();
  // Due later today stands out in the primary colour; carried-over tasks get a quiet amber edge.
  const dueToday = !done && !overdue && task.dueAt && localDate(new Date(task.dueAt), tz) === today;
  const put = async (body: Partial<Task>, msg?: string) => {
    try {
      await api.put(`/tasks/${task.id}`, body);
      // Tasks planned from a goal step also finish that step.
      invalidate(['tasks'], ['reminders'], ['goals']);
      if (msg) toast.success(msg);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const complete = async () => {
    try {
      const saved = await finish(task.id);
      refresh();
      if (!saved.isShrunk) toast.success(`Done: “${task.title}”`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className={cn(
        'relative flex flex-wrap items-center gap-x-3 rounded-2xl border bg-surface px-3',
        compact ? 'py-2' : 'py-3',
        dueToday ? 'border-primary/40 bg-primary-soft/40' : 'border-border',
      )}
    >
      {(dueToday || overdue) && <span aria-hidden className={cn('absolute inset-y-2.5 left-0 w-1 rounded-r-full', dueToday ? 'bg-primary' : 'bg-[#FCD34D]')} />}
      <button
        onClick={() => void (done ? put({ status: 'pending' }) : complete())}
        className="shrink-0 cursor-pointer text-primary"
        aria-label={done ? `Mark “${task.title}” as not done` : `Complete “${task.title}”`}
      >
        {done ? <CheckCircle2 className="h-6 w-6 text-success" /> : <Circle className="h-6 w-6" />}
      </button>
      <button onClick={onOpen} className="min-w-0 flex-1 cursor-pointer text-left">
        <p className={cn('font-semibold leading-snug [overflow-wrap:anywhere]', done && 'text-muted line-through')}>{task.title}</p>
        <FullTask task={task} />
        {(task.dueAt || task.remind) && !done && (
          <p className={cn('mt-0.5 flex items-center gap-1 text-xs', dueToday ? 'font-bold text-primary' : 'text-muted')}>
            {task.remind && <Bell className="h-3 w-3" aria-label="Reminder on" />}
            {dueToday && !task.remind && <Sun className="h-3 w-3" aria-hidden />}
            {task.dueAt && `${overdue ? 'Carried over · ' : ''}${fmtDue(task.dueAt, tz, today, dayEnd)}`}
          </p>
        )}
      </button>
      {!done && (
        <Link
          to={`/focus?task=${task.id}`}
          aria-label={`Focus on “${task.title}”`}
          title="Focus on this"
          className="hidden shrink-0 cursor-pointer rounded-lg p-1 text-muted hover:text-primary sm:block"
        >
          <Target className="h-5 w-5" />
        </Link>
      )}
      {!done && (
        <button
          onClick={() => put({ isTopPriority: !task.isTopPriority })}
          aria-pressed={task.isTopPriority}
          aria-label={task.isTopPriority ? `Unstar “${task.title}”` : `Make “${task.title}” a must-do`}
          className="shrink-0 cursor-pointer rounded-lg p-1 text-muted hover:text-accent-2"
        >
          <Star className={cn('h-5 w-5', task.isTopPriority && 'fill-accent-2 text-accent-2')} />
        </button>
      )}
      {!done && <TaskMenu task={task} onShrink={() => setShrink(true)} />}
      {wantsShrink(task) && (
        <div className="basis-full pb-1 pl-9 pt-1.5">
          <ShrinkPill onClick={() => setShrink(true)} />
        </div>
      )}
      {shrink && <ShrinkSheet item={shrinkableTask(task)} onClose={() => setShrink(false)} />}
    </motion.li>
  );
}

function Group({ title, hint, tasks, onOpen }: { title: string; hint?: string; tasks: Task[]; onOpen: (t: Task) => void }) {
  if (!tasks.length) return null;
  return (
    <section aria-label={title}>
      <h2 className="mb-2 flex items-baseline gap-2 text-sm font-bold">
        {title} {hint && <span className="text-xs font-normal text-muted">{hint}</span>}
      </h2>
      <ul className="space-y-2">
        <AnimatePresence initial={false}>
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} onOpen={() => onOpen(t)} />
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}

export default function TasksPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [dialog, setDialog] = useState<{ open: boolean; task: Task | null }>({ open: false, task: null });
  const q = useDebounced(search.trim(), 300);

  const pending = useQuery({
    queryKey: qk.tasks({ status: 'pending', q, scope: 'plan-pending' }),
    queryFn: () => api.get<Task[]>(`/tasks${qs({ status: 'pending', q: q || undefined, pageSize: 200 })}`),
    placeholderData: (prev) => prev,
  });
  const done = useQuery({
    queryKey: qk.tasks({ status: 'completed', q, scope: 'plan-done' }),
    queryFn: () => api.get<Task[]>(`/tasks${qs({ status: 'completed', q: q || undefined, pageSize: 30 })}`),
    enabled: showDone,
  });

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

  const groups = useMemo(() => {
    const all = pending.data ?? [];
    const must = all.filter((t) => t.isTopPriority);
    const dated = all.filter((t) => !t.isTopPriority && t.dueAt).sort((a, b) => a.dueAt!.localeCompare(b.dueAt!));
    const someday = all.filter((t) => !t.isTopPriority && !t.dueAt);
    return { must, dated, someday };
  }, [pending.data]);
  const open = (t: Task) => setDialog({ open: true, task: t });

  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-5">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tasks…" className="pl-9" aria-label="Search tasks" />
          </div>
          <Button onClick={() => setDialog({ open: true, task: null })}>
            <Plus className="h-4 w-4" /> New task
          </Button>
        </div>
        <ErrorNote error={pending.error} />
        {pending.isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : !(pending.data ?? []).length ? (
          <Card>
            <EmptyState
              icon={<CheckSquare className="h-6 w-6" />}
              title={q ? 'No matching tasks' : 'All clear'}
              action={
                <Button onClick={() => setDialog({ open: true, task: null })}>
                  <Plus className="h-4 w-4" /> Add a task
                </Button>
              }
            />
          </Card>
        ) : (
          <>
            {groups.must[0] ? <FrogHero key={groups.must[0].id} task={groups.must[0]} others={groups.must.length - 1} onOpen={() => open(groups.must[0]!)} /> : !q && <FrogHint />}
            <Group title="Then" hint={`must-dos ${groups.must.length} of ${MAX_MUST_DO}`} tasks={groups.must.slice(1)} onOpen={open} />
            <Group title="Coming up" tasks={groups.dated} onOpen={open} />
            <Group title="Someday" hint="no date" tasks={groups.someday} onOpen={open} />
          </>
        )}
        <div>
          <button onClick={() => setShowDone((s) => !s)} className="cursor-pointer text-sm font-semibold text-primary">
            {showDone ? 'Hide done' : 'Show done'}
          </button>
          {showDone && (
            <ul className="mt-2 space-y-2">
              {(done.data ?? []).map((t) => (
                <TaskRow key={t.id} task={t} onOpen={() => open(t)} compact />
              ))}
              {done.data && !done.data.length && <li className="text-sm text-muted">Nothing done yet.</li>}
            </ul>
          )}
        </div>
      </div>
      <div className="space-y-5">
        <DoneGarden />
        <RemindersSection />
      </div>
      <TaskDialog open={dialog.open} task={dialog.task} onClose={() => setDialog({ open: false, task: null })} />
    </div>
  );
}
