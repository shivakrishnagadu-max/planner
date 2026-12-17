import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Calendar, Check, Mountain, Pencil, Plus, Trash2, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import type { Goal, Milestone } from '@lp/shared';
import { api } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { fmtDate, useToday } from '@/lib/dates';
import { Badge, Button, EmptyState, ErrorNote, Field, Input, Modal, PageHeader, ProgressBar, Select, Skeleton, Tabs, Textarea } from '@/components/ui';
import { cn } from '@/lib/cn';

const CATEGORIES: { value: string; label: string; emoji: string; color: string }[] = [
  { value: 'personal', label: 'Personal', emoji: '🌟', color: 'var(--c1)' },
  { value: 'health', label: 'Health', emoji: '💪', color: 'var(--c4)' },
  { value: 'career', label: 'Career', emoji: '🚀', color: 'var(--c2)' },
  { value: 'family', label: 'Family', emoji: '🏡', color: 'var(--c3)' },
  { value: 'finance', label: 'Finance', emoji: '💰', color: 'var(--c6)' },
  { value: 'learning', label: 'Learning', emoji: '📚', color: 'var(--c5)' },
  { value: 'travel', label: 'Travel', emoji: '✈️', color: 'var(--c1)' },
  { value: 'other', label: 'Other', emoji: '🎯', color: 'var(--c2)' },
];
const cat = (v: string) => CATEGORIES.find((c) => c.value === v) ?? CATEGORIES[CATEGORIES.length - 1]!;

interface GoalForm {
  id?: string;
  title: string;
  description: string;
  category: string;
  targetDate: string;
  status: Goal['status'];
}

function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

function Confetti({ onDone }: { onDone: () => void }) {
  const pieces = Array.from({ length: 28 }, (_, i) => i);
  return (
    <div className="pointer-events-none fixed inset-0 z-[70] overflow-hidden" aria-hidden>
      {pieces.map((i) => {
        const angle = (i / pieces.length) * Math.PI * 2;
        const dist = 140 + (i % 5) * 40;
        return (
          <motion.span
            key={i}
            className="absolute left-1/2 top-1/2 h-3 w-2 rounded-sm"
            style={{ background: `var(--c${(i % 6) + 1})` }}
            initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
            animate={{ x: Math.cos(angle) * dist, y: Math.sin(angle) * dist + 120, opacity: 0, rotate: 360 + i * 20 }}
            transition={{ duration: 1.4, ease: 'easeOut' }}
            onAnimationComplete={i === 0 ? onDone : undefined}
          />
        );
      })}
      <motion.div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-6xl" initial={{ scale: 0 }} animate={{ scale: [0, 1.3, 1], opacity: [1, 1, 0] }} transition={{ duration: 1.5 }}>
        🏆
      </motion.div>
    </div>
  );
}

function MilestoneRow({ m, onToggle, onRename, onDelete }: { m: Milestone; onToggle: () => void; onRename: (t: string) => void; onDelete: () => void }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(m.title);
  return (
    <li className="group flex items-center gap-2 py-1">
      <button
        onClick={onToggle}
        aria-pressed={m.done}
        aria-label={`${m.done ? 'Mark not done' : 'Mark done'}: ${m.title}`}
        className={cn('grid h-5 w-5 shrink-0 cursor-pointer place-items-center rounded-md border-2 transition', m.done ? 'border-success bg-success text-white' : 'border-border')}
      >
        {m.done && <Check className="h-3 w-3" />}
      </button>
      {editing ? (
        <form
          className="flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim() && title !== m.title) onRename(title.trim());
            setEditing(false);
          }}
        >
          <Input autoFocus className="h-8" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} onBlur={() => setEditing(false)} aria-label="Milestone title" />
        </form>
      ) : (
        <span className={cn('min-w-0 flex-1 truncate text-sm', m.done && 'text-muted line-through')}>{m.title}</span>
      )}
      {m.dueDate && !editing && <span className="text-[11px] text-muted">{fmtDate(m.dueDate, { day: 'numeric', month: 'short' })}</span>}
      <span className="flex opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
        <Button variant="ghost" size="iconSm" aria-label={`Rename ${m.title}`} onClick={() => setEditing(true)}>
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button variant="ghost" size="iconSm" aria-label={`Delete ${m.title}`} onClick={onDelete}>
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </span>
    </li>
  );
}

function GoalCard({ goal, today, onEdit, onStatus, onDelete }: { goal: Goal; today: string; onEdit: () => void; onStatus: (s: Goal['status']) => void; onDelete: () => void }) {
  const invalidate = useInvalidate();
  const [newMs, setNewMs] = useState('');
  const c = cat(goal.category);
  const left = goal.targetDate ? daysBetween(today, goal.targetDate) : null;
  const refresh = () => invalidate(qk.goals);
  const onErr = (e: unknown) => toast.error((e as Error).message);

  const addMs = useMutation({ mutationFn: (title: string) => api.post(`/goals/${goal.id}/milestones`, { title }), onSuccess: () => { refresh(); setNewMs(''); }, onError: onErr });
  const updMs = useMutation({ mutationFn: (v: { id: string; body: Record<string, unknown> }) => api.put(`/milestones/${v.id}`, v.body), onSuccess: refresh, onError: onErr });
  const delMs = useMutation({ mutationFn: (id: string) => api.del(`/milestones/${id}`), onSuccess: refresh, onError: onErr });

  return (
    <motion.li layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} className="card relative flex flex-col overflow-hidden p-0">
      <div className="h-2" style={{ background: c.color }} />
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-2xl" style={{ background: `color-mix(in srgb, ${c.color} 18%, transparent)` }} aria-hidden>
            {c.emoji}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-lg font-bold leading-snug">{goal.title}</h3>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Badge>{c.label}</Badge>
              {goal.status === 'achieved' && <Badge tone="success">🏆 Achieved</Badge>}
              {goal.status === 'paused' && <Badge tone="warning">Paused</Badge>}
            </div>
          </div>
          <Button variant="ghost" size="iconSm" aria-label={`Edit ${goal.title}`} onClick={onEdit}>
            <Pencil className="h-4 w-4" />
          </Button>
        </div>
        {goal.description && <p className="text-sm text-muted">{goal.description}</p>}

        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="font-semibold">{Math.round(goal.progress * 100)}% complete</span>
            {goal.targetDate && (
              <span className={cn('inline-flex items-center gap-1', left !== null && left < 0 && goal.status !== 'achieved' ? 'text-danger' : 'text-muted')}>
                <Calendar className="h-3 w-3" />
                {goal.status === 'achieved' ? fmtDate(goal.targetDate, { day: 'numeric', month: 'short', year: 'numeric' }) : left === 0 ? 'Due today' : left! > 0 ? `${left} days left` : `${-left!} days overdue`}
              </span>
            )}
          </div>
          <ProgressBar value={goal.progress} color={c.color} />
        </div>

        <div>
          <p className="mb-1 text-xs font-semibold text-muted">Milestones</p>
          {goal.milestones.length === 0 && <p className="text-xs text-muted">Break your goal into small steps.</p>}
          <ul>
            {goal.milestones.map((m) => (
              <MilestoneRow
                key={m.id}
                m={m}
                onToggle={() => updMs.mutate({ id: m.id, body: { done: !m.done } })}
                onRename={(title) => updMs.mutate({ id: m.id, body: { title } })}
                onDelete={() => delMs.mutate(m.id)}
              />
            ))}
          </ul>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (newMs.trim()) addMs.mutate(newMs.trim());
            }}
          >
            <Input className="h-8" maxLength={200} placeholder="Add a milestone…" value={newMs} onChange={(e) => setNewMs(e.target.value)} aria-label={`New milestone for ${goal.title}`} />
            <Button size="sm" variant="soft" type="submit" loading={addMs.isPending} aria-label="Add milestone">
              <Plus className="h-4 w-4" />
            </Button>
          </form>
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {goal.status !== 'achieved' ? (
            <Button size="sm" variant="gradient" onClick={() => onStatus('achieved')}>
              <Trophy className="h-4 w-4" /> Mark achieved
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => onStatus('active')}>
              Reopen
            </Button>
          )}
          {goal.status === 'active' && (
            <Button size="sm" variant="ghost" onClick={() => onStatus('paused')}>
              Pause
            </Button>
          )}
          {goal.status === 'paused' && (
            <Button size="sm" variant="ghost" onClick={() => onStatus('active')}>
              Resume
            </Button>
          )}
          <Button size="iconSm" variant="ghost" className="ml-auto" aria-label={`Delete ${goal.title}`} onClick={onDelete}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </motion.li>
  );
}

export default function GoalsPage() {
  const today = useToday();
  const invalidate = useInvalidate();
  const [filter, setFilter] = useState<'active' | 'achieved' | 'all'>('active');
  const [form, setForm] = useState<GoalForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);

  const goals = useQuery({ queryKey: qk.goals, queryFn: () => api.get<Goal[]>('/goals') });
  const refresh = () => invalidate(qk.goals);

  const save = useMutation({
    mutationFn: (f: GoalForm) => {
      const body = { title: f.title, description: f.description || null, category: f.category, targetDate: f.targetDate || null, status: f.status };
      return f.id ? api.put(`/goals/${f.id}`, body) : api.post('/goals', body);
    },
    onSuccess: (_d, f) => {
      refresh();
      setForm(null);
      toast.success(f.id ? 'Goal updated' : 'New goal set — dream big! ✨');
    },
    onError: (e) => setError((e as Error).message),
  });
  const status = useMutation({
    mutationFn: (v: { id: string; status: Goal['status'] }) => api.put(`/goals/${v.id}`, { status: v.status }),
    onSuccess: (_d, v) => {
      refresh();
      if (v.status === 'achieved') {
        setCelebrate(true);
        toast.success('Goal achieved! So proud of you 🎉');
      }
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/goals/${id}`),
    onSuccess: () => {
      refresh();
      toast.success('Goal deleted');
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const list = (goals.data ?? []).filter((g) => (filter === 'all' ? true : filter === 'achieved' ? g.status === 'achieved' : g.status !== 'achieved'));
  const achieved = (goals.data ?? []).filter((g) => g.status === 'achieved').length;
  const open = (f: GoalForm) => {
    setError(null);
    setForm(f);
  };
  const blank = (): GoalForm => ({ title: '', description: '', category: 'personal', targetDate: '', status: 'active' });

  return (
    <div>
      <PageHeader
        title="Goals"
        subtitle={goals.data?.length ? `${achieved} of ${goals.data.length} goals achieved — keep climbing!` : 'Your vision board for the life you’re building.'}
        icon={<Mountain className="h-6 w-6" />}
        actions={
          <>
            <Tabs
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'achieved', label: 'Achieved' },
                { value: 'all', label: 'All' },
              ]}
            />
            <Button onClick={() => open(blank())}>
              <Plus className="h-4 w-4" /> New goal
            </Button>
          </>
        }
      />

      {goals.isLoading && (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-72" />
          ))}
        </div>
      )}
      <ErrorNote error={goals.error} />
      {goals.data && list.length === 0 && (
        <div className="card">
          <EmptyState
            icon={<Mountain className="h-6 w-6" />}
            title={filter === 'achieved' ? 'No achieved goals yet' : 'No goals here yet'}
            text={filter === 'achieved' ? 'Your trophies will shine here. You’re on your way!' : 'What would make this year amazing? Write it down as your first goal.'}
            action={filter !== 'achieved' ? <Button onClick={() => open(blank())}>Set a goal</Button> : undefined}
          />
        </div>
      )}
      <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        <AnimatePresence>
          {list.map((g) => (
            <GoalCard
              key={g.id}
              goal={g}
              today={today}
              onEdit={() => open({ id: g.id, title: g.title, description: g.description ?? '', category: g.category, targetDate: g.targetDate ?? '', status: g.status })}
              onStatus={(s) => status.mutate({ id: g.id, status: s })}
              onDelete={() => confirm(`Delete “${g.title}” and its milestones?`) && remove.mutate(g.id)}
            />
          ))}
        </AnimatePresence>
      </ul>

      {celebrate && <Confetti onDone={() => setCelebrate(false)} />}

      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Edit goal' : 'New goal'}
        footer={
          <>
            <Button variant="outline" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button loading={save.isPending} onClick={() => (form?.title.trim() ? save.mutate(form) : setError('Give your goal a title'))}>
              Save
            </Button>
          </>
        }
      >
        {form && (
          <div className="grid gap-4">
            <Field label="Goal">{(id) => <Input id={id} maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Run a half marathon" />}</Field>
            <Field label="Why it matters (optional)">{(id) => <Textarea id={id} maxLength={4000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />}</Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Category">
                {(id) => (
                  <Select id={id} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.emoji} {c.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Target date">{(id) => <Input id={id} type="date" value={form.targetDate} onChange={(e) => setForm({ ...form, targetDate: e.target.value })} />}</Field>
              <Field label="Status">
                {(id) => (
                  <Select id={id} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Goal['status'] })}>
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="achieved">Achieved</option>
                  </Select>
                )}
              </Field>
            </div>
            <ErrorNote error={error ? new Error(error) : null} />
          </div>
        )}
      </Modal>
    </div>
  );
}
