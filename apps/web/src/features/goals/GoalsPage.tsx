import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, ListChecks, Mountain, Pause, Pencil, Play, Plus, Sun, Trash2, Trophy, X } from 'lucide-react';
import { toast } from 'sonner';
import { localDate, type Goal } from '@lp/shared';
import { api } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { fmtDate, useTimeZone, useToday } from '@/lib/dates';
import { Button, Card, EmptyState, ErrorNote, Field, Input, Modal, Skeleton, Textarea } from '@/components/ui';
import { cn } from '@/lib/cn';
import { FutureNote, GoalTrail, LetterModal } from './GoalVisuals';

/**
 * A goal is a title, a "why" and small steps. Steps are stored as milestones, in order: the first
 * unfinished one is the "next step", the rest wait below it. No categories, no percentages.
 */
function nextStep(g: Goal) {
  return g.milestones.find((m) => !m.done) ?? null;
}

/** "Buy shoes\n- Walk 2 km, Run 1 km" → one step per line (bullets and numbering dropped). */
export function parseSteps(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^\s*(?:[-*•·]|\d+[.)])\s*/, '')
        .trim()
        .slice(0, 200),
    )
    .filter((l) => l && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase()))
    .slice(0, 20);
}

/** Add steps one after another, so they keep the order they were written in. */
async function addSteps(goalId: string, steps: string[], toTasks = false) {
  for (const title of steps) {
    const g = await api.post<Goal>(`/goals/${goalId}/milestones`, { title });
    if (toTasks) {
      // The step just added is last (milestones come back in position order). Planning it as a
      // someday task is idempotent server-side: one pending task per step, linked to the goal.
      const step = g.milestones[g.milestones.length - 1];
      if (step) await api.post(`/milestones/${step.id}/task`, { when: 'someday' });
    }
  }
}

function AddSteps({ goalId, first, onAdded }: { goalId: string; first: boolean; onAdded: () => void }) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const steps = parseSteps(draft);
  const save = async () => {
    if (!steps.length) return;
    setBusy(true);
    try {
      await addSteps(goalId, steps);
      setDraft('');
      onAdded();
      if (steps.length > 1) toast.success(`${steps.length} steps added`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="flex items-start gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Textarea
        value={draft}
        rows={Math.min(5, Math.max(1, draft.split('\n').length))}
        maxLength={4000}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          // Enter adds; Shift+Enter starts another step.
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void save();
          }
        }}
        placeholder={first ? "What's the next small step? (Shift+Enter for another)" : 'Add more small steps, one per line'}
        aria-label="Add small steps"
        className="min-h-9 resize-none py-1.5 text-sm"
      />
      <Button size="sm" type="submit" loading={busy} disabled={!steps.length} aria-label={steps.length > 1 ? `Add ${steps.length} steps` : 'Add step'}>
        {steps.length > 1 ? `Add ${steps.length}` : <Plus className="h-4 w-4" />}
      </Button>
    </form>
  );
}

function GoalCard({ goal, onEdit, onAchieved }: { goal: Goal; onEdit: () => void; onAchieved: (g: Goal) => void }) {
  const invalidate = useInvalidate();
  const tz = useTimeZone();
  const today = useToday();
  const [showDone, setShowDone] = useState(false);
  const [showLater, setShowLater] = useState(false);
  const step = nextStep(goal);
  const later = goal.milestones.filter((m) => !m.done && m.id !== step?.id);
  const doneSteps = goal.milestones.filter((m) => m.done).sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''));
  const stepsDone = doneSteps.length;
  const plan = useMutation({
    mutationFn: (v: { id: string; when: 'today' | 'someday' }) => api.post(`/milestones/${v.id}/task`, { when: v.when }),
    onSuccess: (_d, v) => {
      invalidate(qk.goals, ['tasks']);
      toast.success(v.when === 'today' ? "Added to today's tasks" : 'Added to your tasks for someday');
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const refresh = () => invalidate(qk.goals);
  const onErr = (e: unknown) => toast.error((e as Error).message);
  const finish = useMutation({
    mutationFn: (id: string) => api.put(`/milestones/${id}`, { done: true }),
    onSuccess: () => {
      invalidate(qk.goals, ['tasks'], ['reminders']);
      toast.success(later.length ? 'Step done. On to the next one.' : 'Step done — what comes next?');
    },
    onError: onErr,
  });
  const removeStep = useMutation({
    mutationFn: (id: string) => api.del(`/milestones/${id}`),
    onSuccess: () => invalidate(qk.goals, ['tasks']),
    onError: onErr,
  });
  const status = useMutation({
    mutationFn: (s: Goal['status']) => api.put(`/goals/${goal.id}`, { status: s }),
    onSuccess: (_d, s) => {
      refresh();
      if (s === 'achieved') {
        if (goal.futureNote) onAchieved(goal);
        else toast.success(`🏆 ${goal.title} — achieved!`);
      }
    },
    onError: onErr,
  });

  return (
    <motion.li layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="card flex flex-col gap-3 p-5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg font-bold leading-snug">
            {goal.status === 'achieved' && '🏆 '}
            {goal.title}
          </h3>
          {goal.description && <p className="mt-0.5 text-sm text-muted">Why: {goal.description}</p>}
        </div>
        <Button variant="ghost" size="iconSm" aria-label={`Edit ${goal.title}`} onClick={onEdit}>
          <Pencil className="h-4 w-4" />
        </Button>
      </div>

      <GoalTrail goal={goal} />
      {goal.futureNote && <FutureNote note={goal.futureNote} open={goal.status === 'achieved'} />}

      {goal.status === 'active' && step && (
        <div className="flex items-start gap-3 rounded-xl bg-primary-soft px-3 py-2.5">
          <button
            onClick={() => finish.mutate(step.id)}
            aria-label={`Done: ${step.title}`}
            className="mt-1 grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-md border-2 border-primary text-primary hover:bg-primary hover:text-on-primary"
          >
            <Check className="h-3.5 w-3.5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">Next step</p>
            <p className="truncate text-sm font-semibold">{step.title}</p>
            {step.task ? (
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                <ListChecks className="h-3 w-3" />
                <Link to="/plan/tasks" className="font-semibold text-primary hover:underline">
                  {step.task.dueAt && localDate(new Date(step.task.dueAt), tz) === today ? "In today's tasks" : step.task.dueAt ? 'In your tasks' : 'In your tasks · someday'}
                </Link>
                {!(step.task.dueAt && localDate(new Date(step.task.dueAt), tz) === today) && (
                  <button onClick={() => plan.mutate({ id: step.id, when: 'today' })} className="cursor-pointer font-semibold text-primary hover:underline">
                    Do it today
                  </button>
                )}
              </p>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  loading={plan.isPending && plan.variables?.when === 'today'}
                  onClick={() => plan.mutate({ id: step.id, when: 'today' })}
                >
                  <Sun className="h-3 w-3" /> Do it today
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  loading={plan.isPending && plan.variables?.when === 'someday'}
                  onClick={() => plan.mutate({ id: step.id, when: 'someday' })}
                >
                  <ListChecks className="h-3 w-3" /> Add to tasks · someday
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
      {goal.status === 'active' && showLater && later.length > 0 && (
        <ol className="space-y-1" aria-label={`Later steps for ${goal.title}`}>
          {later.map((m, k) => (
            <li key={m.id} className="group flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-surface-2">
              <button
                onClick={() => finish.mutate(m.id)}
                aria-label={`Done: ${m.title}`}
                className="grid h-5 w-5 shrink-0 cursor-pointer place-items-center rounded border-2 border-border text-transparent hover:border-primary hover:text-primary"
              >
                <Check className="h-3 w-3" />
              </button>
              <span className="w-4 shrink-0 text-[11px] font-semibold text-muted">{k + 2}.</span>
              <span className="min-w-0 flex-1 truncate text-sm">{m.title}</span>
              {m.task ? (
                <span className="shrink-0 text-[11px] text-muted">{m.task.dueAt && localDate(new Date(m.task.dueAt), tz) === today ? 'today' : 'in tasks'}</span>
              ) : (
                <button
                  onClick={() => plan.mutate({ id: m.id, when: 'today' })}
                  className="shrink-0 cursor-pointer text-[11px] font-semibold text-primary opacity-70 hover:underline group-hover:opacity-100"
                  aria-label={`Do “${m.title}” today`}
                >
                  Do today
                </button>
              )}
              <button
                onClick={() => removeStep.mutate(m.id)}
                aria-label={`Remove step: ${m.title}`}
                className="shrink-0 cursor-pointer rounded p-0.5 text-muted opacity-0 hover:text-danger focus:opacity-100 group-hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ol>
      )}
      {goal.status === 'active' && <AddSteps goalId={goal.id} first={!step} onAdded={refresh} />}

      {showDone && doneSteps.length > 0 && (
        <ul className="space-y-1 rounded-xl bg-surface-2 px-3 py-2" aria-label={`Steps done for ${goal.title}`}>
          {doneSteps.map((m) => (
            <li key={m.id} className="flex items-center gap-2 text-sm">
              <Check className="h-3.5 w-3.5 shrink-0 text-success" />
              <span className="min-w-0 flex-1 truncate text-muted line-through">{m.title}</span>
              {m.doneAt && <span className="shrink-0 text-[11px] text-muted">{fmtDate(localDate(new Date(m.doneAt), tz), { day: 'numeric', month: 'short' })}</span>}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
        {goal.status === 'active' && later.length > 0 && (
          <button onClick={() => setShowLater((s) => !s)} aria-expanded={showLater} className="inline-flex cursor-pointer items-center gap-1 font-semibold text-primary hover:underline">
            {later.length} more step{later.length === 1 ? '' : 's'} <ChevronDown className={cn('h-3.5 w-3.5 transition', showLater && 'rotate-180')} />
          </button>
        )}
        {stepsDone > 0 && (
          <button onClick={() => setShowDone((s) => !s)} aria-expanded={showDone} className="inline-flex cursor-pointer items-center gap-1 font-semibold text-primary hover:underline">
            {stepsDone} step{stepsDone === 1 ? '' : 's'} done <ChevronDown className={cn('h-3.5 w-3.5 transition', showDone && 'rotate-180')} />
          </button>
        )}
        <span className="flex-1" />
        {goal.status === 'active' ? (
          <>
            <Button size="sm" variant="ghost" onClick={() => status.mutate('paused')}>
              <Pause className="h-3.5 w-3.5" /> Pause
            </Button>
            <Button size="sm" variant="soft" onClick={() => status.mutate('achieved')}>
              <Trophy className="h-3.5 w-3.5" /> Achieved
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => status.mutate('active')}>
            <Play className="h-3.5 w-3.5" /> Make active
          </Button>
        )}
      </div>
    </motion.li>
  );
}

function GoalDialog({ open, goal, onClose }: { open: boolean; goal: Goal | null; onClose: () => void }) {
  const invalidate = useInvalidate();
  const [title, setTitle] = useState('');
  const [why, setWhy] = useState('');
  const [steps, setSteps] = useState('');
  const [note, setNote] = useState('');
  const [stepsToTasks, setStepsToTasks] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    if (!open) return;
    setTitle(goal?.title ?? '');
    setWhy(goal?.description ?? '');
    setSteps('');
    setNote(goal?.futureNote ?? '');
    setStepsToTasks(false);
    setError(null);
    setConfirmDelete(false);
  }, [open, goal]);

  const save = async () => {
    if (!title.trim()) return setError(new Error('Name your goal'));
    setSaving(true);
    setError(null);
    try {
      const body = {
        title: title.trim(),
        description: why.trim() || null,
        futureNote: note.trim() || null,
      };
      const g = goal ? await api.put<Goal>(`/goals/${goal.id}`, body) : await api.post<Goal>('/goals', body);
      const newSteps = parseSteps(steps);
      await addSteps(g.id, newSteps, stepsToTasks);
      invalidate(qk.goals, ['tasks']);
      toast.success(
        stepsToTasks && newSteps.length
          ? `${goal ? 'Goal updated' : 'Goal added'} · ${newSteps.length} step${newSteps.length === 1 ? '' : 's'} added to tasks`
          : goal
            ? 'Goal updated'
            : 'Goal added',
      );
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!goal) return;
    setSaving(true);
    try {
      await api.del(`/goals/${goal.id}`);
      invalidate(qk.goals);
      toast.success('Goal deleted');
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={goal ? 'Edit goal' : 'New goal'}
      footer={
        <>
          {goal &&
            (confirmDelete ? (
              <Button variant="danger" className="mr-auto" loading={saving} onClick={remove}>
                Delete goal and its steps
              </Button>
            ) : (
              <Button variant="ghost" className="mr-auto" onClick={() => setConfirmDelete(true)} aria-label="Delete goal">
                <Trash2 className="h-4 w-4" />
              </Button>
            ))}
          <Button loading={saving} onClick={save}>
            <Check className="h-4 w-4" /> Save
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Goal">{(id) => <Input id={id} maxLength={200} placeholder="Run a 10K" value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
        <Field label="Why it matters" hint="Optional — a line to come back to">
          {(id) => <Textarea id={id} rows={2} maxLength={4000} placeholder="To feel strong and keep up with my kids" value={why} onChange={(e) => setWhy(e.target.value)} />}
        </Field>
        <Field label="Note from future me" hint="Optional — write as if you've already done it. It opens like a letter when you mark the goal achieved.">
          {(id) => <Textarea id={id} rows={3} maxLength={1000} placeholder="Hey, you did it! Remember how hard the first 2 km felt?" value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        <Field
          label={goal ? 'Add small steps' : 'Small steps'}
          hint={`Optional — one per line, in the order you'll do them${parseSteps(steps).length > 1 ? ` · ${parseSteps(steps).length} steps` : ''}`}
        >
          {(id) => (
            <Textarea id={id} rows={4} maxLength={4000} placeholder={'Buy running shoes\nWalk 2 km three times\nRun 1 km without stopping'} value={steps} onChange={(e) => setSteps(e.target.value)} />
          )}
        </Field>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-surface-2 px-3 py-2.5 text-sm">
          <input
            type="checkbox"
            checked={stepsToTasks}
            onChange={(e) => setStepsToTasks(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--primary)]"
          />
          <span>
            Add {goal ? 'these new small steps' : 'all small steps'} to tasks
            <span className="block text-xs text-muted">Each step becomes a task for someday (no date), linked to this goal. You can move them to a day anytime.</span>
          </span>
        </label>
        <p className="text-xs leading-relaxed text-muted">
          Small steps + a note from future you — inspired by <em>Atomic Habits</em> by James Clear (tiny steps, identity-based goals) and future-self
          letter research: make the next step easy, and hear from the you who already did it.
        </p>
        <ErrorNote error={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export default function GoalsPage() {
  const goals = useQuery({ queryKey: qk.goals, queryFn: () => api.get<Goal[]>('/goals') });
  const [dialog, setDialog] = useState<{ open: boolean; goal: Goal | null }>({ open: false, goal: null });
  const [showOther, setShowOther] = useState(false);
  const [letter, setLetter] = useState<Goal | null>(null);
  const all = goals.data ?? [];
  const active = all.filter((g) => g.status === 'active');
  const other = all.filter((g) => g.status !== 'active');

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <Button onClick={() => setDialog({ open: true, goal: null })}>
          <Plus className="h-4 w-4" /> New goal
        </Button>
      </div>
      <ErrorNote error={goals.error} />
      {goals.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : !all.length ? (
        <Card>
          <EmptyState
            icon={<Mountain className="h-6 w-6" />}
            title="What do you want to work towards?"
            text="A goal here is just a title, why it matters, and the next small step."
            action={
              <Button onClick={() => setDialog({ open: true, goal: null })}>
                <Plus className="h-4 w-4" /> Add a goal
              </Button>
            }
          />
        </Card>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          <AnimatePresence>
            {active.map((g) => (
              <GoalCard key={g.id} goal={g} onEdit={() => setDialog({ open: true, goal: g })} onAchieved={setLetter} />
            ))}
          </AnimatePresence>
        </ul>
      )}
      {other.length > 0 && (
        <div>
          <button onClick={() => setShowOther((s) => !s)} className="cursor-pointer text-sm font-semibold text-primary">
            {showOther ? 'Hide' : 'Show'} achieved & paused ({other.length})
          </button>
          {showOther && (
            <ul className="mt-3 grid gap-4 md:grid-cols-2">
              {other.map((g) => (
                <GoalCard key={g.id} goal={g} onEdit={() => setDialog({ open: true, goal: g })} onAchieved={setLetter} />
              ))}
            </ul>
          )}
        </div>
      )}
      <GoalDialog open={dialog.open} goal={dialog.goal} onClose={() => setDialog({ open: false, goal: null })} />
      <LetterModal goal={letter} onClose={() => setLetter(null)} />
    </div>
  );
}
