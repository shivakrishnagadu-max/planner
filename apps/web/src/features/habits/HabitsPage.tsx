import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Archive, ArchiveRestore, Flame, Pencil, Plus, Repeat, Trash2, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { isScheduledOn, type Habit } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { addDays, fmtDate, useToday } from '@/lib/dates';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorNote, Field, Input, Modal, PageHeader, Select, Skeleton, Tabs } from '@/components/ui';
import { cn } from '@/lib/cn';
import { AreaChart } from '@/features/health/charts';

const ICONS = ['🧘', '🏃', '📚', '💧', '🥗', '😴', '✍️', '🎸', '🧹', '🌱', '💪', '🙏', '🚶', '🦷', '💊', '🎨'];
const COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#a855f7'];
const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface HabitForm {
  id?: string;
  name: string;
  icon: string;
  color: string;
  frequency: 'daily' | 'weekly' | 'custom';
  targetPerWeek: number;
  daysOfWeek: number[];
}

function describe(h: Habit) {
  if (h.frequency === 'weekly') return `${h.targetPerWeek ?? 1}× per week`;
  if (h.frequency === 'custom') return (h.daysOfWeek ?? []).map((d) => DAY_LABELS[d]).join(', ');
  return 'Every day';
}

function HabitCard({ habit, today, days, onToggle, onEdit, onArchive, onDelete }: {
  habit: Habit;
  today: string;
  days: string[];
  onToggle: (date: string, done: boolean) => void;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const done = new Set(habit.doneDates);
  const color = habit.color ?? 'var(--primary)';
  const doneToday = done.has(today);
  const scheduledToday = isScheduledOn(habit, today);
  return (
    <motion.li layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={cn('card flex flex-col gap-4 p-5', habit.archived && 'opacity-60')}>
      <div className="flex items-start gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-2xl" style={{ background: `color-mix(in srgb, ${color} 18%, transparent)` }} aria-hidden>
          {habit.icon || '✨'}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg font-bold">{habit.name}</p>
          <p className="text-xs text-muted">{describe(habit)}</p>
        </div>
        <div className="flex gap-0.5">
          <Button variant="ghost" size="iconSm" aria-label={`Edit ${habit.name}`} onClick={onEdit}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="iconSm" aria-label={habit.archived ? `Restore ${habit.name}` : `Archive ${habit.name}`} onClick={onArchive}>
            {habit.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
          </Button>
          <Button variant="ghost" size="iconSm" aria-label={`Delete ${habit.name}`} onClick={onDelete}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-surface-2 p-2">
          <p className="stat flex items-center justify-center gap-1 text-xl font-bold">
            <Flame className="h-4 w-4 text-accent" /> {habit.streak.current}
          </p>
          <p className="text-[10px] text-muted">current {habit.streak.unit}</p>
        </div>
        <div className="rounded-xl bg-surface-2 p-2">
          <p className="stat flex items-center justify-center gap-1 text-xl font-bold">
            <Trophy className="h-4 w-4 text-accent-2" /> {habit.streak.best}
          </p>
          <p className="text-[10px] text-muted">best {habit.streak.unit}</p>
        </div>
        <div className="rounded-xl bg-surface-2 p-2">
          <p className="stat text-xl font-bold">{Math.round(habit.rate30 * 100)}%</p>
          <p className="text-[10px] text-muted">last 30 days</p>
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-[11px] font-semibold text-muted">Last 28 days — tap to check off</p>
        <div className="grid grid-cols-7 gap-1.5">
          {days.map((d) => {
            const isDone = done.has(d);
            const scheduled = isScheduledOn(habit, d);
            const future = d > today;
            return (
              <button
                key={d}
                disabled={future || habit.archived}
                onClick={() => onToggle(d, !isDone)}
                aria-pressed={isDone}
                aria-label={`${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}: ${isDone ? 'done' : scheduled ? 'not done' : 'not scheduled'}`}
                title={fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}
                className={cn(
                  'aspect-square cursor-pointer rounded-md border transition hover:scale-110 disabled:cursor-not-allowed disabled:hover:scale-100',
                  isDone ? 'border-transparent' : 'border-border bg-surface-2',
                  !scheduled && !isDone && 'opacity-35',
                  d === today && 'ring-2 ring-primary ring-offset-1 ring-offset-surface',
                )}
                style={isDone ? { background: color } : undefined}
              />
            );
          })}
        </div>
      </div>

      {!habit.archived && (
        <Button variant={doneToday ? 'soft' : 'primary'} onClick={() => onToggle(today, !doneToday)} style={doneToday ? undefined : { background: color, color: '#fff' }}>
          {doneToday ? '✅ Done today — undo' : scheduledToday ? 'Mark done today' : 'Not scheduled today — do it anyway'}
        </Button>
      )}
    </motion.li>
  );
}

export default function HabitsPage() {
  const today = useToday();
  const invalidate = useInvalidate();
  const [view, setView] = useState<'active' | 'archived'>('active');
  const [form, setForm] = useState<HabitForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const from = addDays(today, -27);
  const days = Array.from({ length: 28 }, (_, i) => addDays(from, i));

  const habits = useQuery({
    queryKey: [...qk.habits(from, today), view],
    queryFn: () => api.get<Habit[]>(`/habits${qs({ from, to: today, archived: view === 'archived' ? 'true' : 'false' })}`),
  });

  const refresh = () => invalidate(['habits']);
  const save = useMutation({
    mutationFn: (f: HabitForm) => {
      const body = {
        name: f.name,
        icon: f.icon || null,
        color: f.color,
        frequency: f.frequency,
        targetPerWeek: f.frequency === 'weekly' ? f.targetPerWeek : null,
        daysOfWeek: f.frequency === 'custom' ? f.daysOfWeek : null,
      };
      return f.id ? api.put(`/habits/${f.id}`, body) : api.post('/habits', body);
    },
    onSuccess: (_d, f) => {
      refresh();
      setForm(null);
      toast.success(f.id ? 'Habit updated' : 'New habit created — you’ve got this! 🌱');
    },
    onError: (e) => setError((e as Error).message),
  });
  const toggle = useMutation({
    mutationFn: (v: { id: string; date: string; done: boolean }) => api.post<Habit>(`/habits/${v.id}/logs`, { date: v.date, done: v.done }),
    onSuccess: (h, v) => {
      refresh();
      if (v.done && v.date === today && h?.streak.current && h.streak.current > 1) toast.success(`🔥 ${h.streak.current} ${h.streak.unit} streak!`);
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const archive = useMutation({
    mutationFn: (h: Habit) => api.put(`/habits/${h.id}`, { archived: !h.archived }),
    onSuccess: (_d, h) => {
      refresh();
      toast.success(h.archived ? 'Habit restored' : 'Habit archived');
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/habits/${id}`),
    onSuccess: () => {
      refresh();
      toast.success('Habit deleted');
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const open = (f: HabitForm) => {
    setError(null);
    setForm(f);
  };
  const blank = (): HabitForm => ({ name: '', icon: ICONS[0]!, color: COLORS[3]!, frequency: 'daily', targetPerWeek: 3, daysOfWeek: [1, 3, 5] });
  const submit = () => {
    if (!form) return;
    if (!form.name.trim()) return setError('Give your habit a name');
    if (form.frequency === 'custom' && !form.daysOfWeek.length) return setError('Pick at least one day');
    save.mutate(form);
  };

  // Overall completion per day for daily/custom habits that existed on that day.
  const list = habits.data ?? [];
  const points = days.map((d) => {
    const relevant = list.filter((h) => h.frequency !== 'weekly' && h.createdAt.slice(0, 10) <= d && isScheduledOn(h, d));
    const doneN = relevant.filter((h) => h.doneDates.includes(d)).length;
    return { label: fmtDate(d, { day: 'numeric', month: 'short' }), value: relevant.length ? doneN / relevant.length : 0 };
  });
  const todayRelevant = list.filter((h) => isScheduledOn(h, today) && h.frequency !== 'weekly');
  const todayDone = todayRelevant.filter((h) => h.doneDates.includes(today)).length;

  return (
    <div>
      <PageHeader
        title="Habits"
        subtitle="Tiny steps, every day. Streaks keep the spark alive."
        icon={<Repeat className="h-6 w-6" />}
        actions={
          <>
            <Tabs value={view} onChange={setView} options={[{ value: 'active', label: 'Active' }, { value: 'archived', label: 'Archived' }]} />
            <Button onClick={() => open(blank())}>
              <Plus className="h-4 w-4" /> New habit
            </Button>
          </>
        }
      />

      {view === 'active' && list.length > 0 && (
        <Card className="mb-6">
          <CardHeader
            title="Overall progress"
            subtitle="Share of scheduled daily habits completed, last 28 days"
            action={
              <Badge tone="primary">
                Today {todayDone}/{todayRelevant.length}
              </Badge>
            }
          />
          <AreaChart points={points} ariaLabel="Daily habit completion over the last 28 days" />
        </Card>
      )}

      {habits.isLoading && (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-80" />
          ))}
        </div>
      )}
      <ErrorNote error={habits.error} />
      {habits.data?.length === 0 && (
        <Card>
          <EmptyState
            icon={<Repeat className="h-6 w-6" />}
            title={view === 'active' ? 'No habits yet' : 'No archived habits'}
            text={view === 'active' ? 'Start with one small habit — like drinking a glass of water after waking up.' : undefined}
            action={view === 'active' ? <Button onClick={() => open(blank())}>Create your first habit</Button> : undefined}
          />
        </Card>
      )}
      <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((h) => (
          <HabitCard
            key={h.id}
            habit={h}
            today={today}
            days={days}
            onToggle={(date, done) => toggle.mutate({ id: h.id, date, done })}
            onEdit={() => open({ id: h.id, name: h.name, icon: h.icon ?? '', color: h.color ?? COLORS[3]!, frequency: h.frequency, targetPerWeek: h.targetPerWeek ?? 3, daysOfWeek: h.daysOfWeek ?? [] })}
            onArchive={() => archive.mutate(h)}
            onDelete={() => confirm(`Delete “${h.name}” and all its history?`) && remove.mutate(h.id)}
          />
        ))}
      </ul>

      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Edit habit' : 'New habit'}
        footer={
          <>
            <Button variant="outline" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button loading={save.isPending} onClick={submit}>
              Save
            </Button>
          </>
        }
      >
        {form && (
          <div className="grid gap-4">
            <Field label="Name">{(id) => <Input id={id} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Morning meditation" />}</Field>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted">Icon</p>
              <div className="flex flex-wrap gap-1.5">
                {ICONS.map((i) => (
                  <button
                    key={i}
                    type="button"
                    aria-pressed={form.icon === i}
                    aria-label={`Icon ${i}`}
                    onClick={() => setForm({ ...form, icon: i })}
                    className={cn('grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-xl transition', form.icon === i ? 'bg-primary-soft ring-2 ring-primary' : 'bg-surface-2')}
                  >
                    {i}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted">Colour</p>
              <div className="flex gap-2">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={form.color === c}
                    aria-label={`Colour ${c}`}
                    onClick={() => setForm({ ...form, color: c })}
                    className={cn('h-9 w-9 cursor-pointer rounded-full transition', form.color === c && 'ring-4 ring-ring ring-offset-2 ring-offset-bg')}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </div>
            <Field label="Frequency">
              {(id) => (
                <Select id={id} value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as HabitForm['frequency'] })}>
                  <option value="daily">Every day</option>
                  <option value="weekly">A number of times per week</option>
                  <option value="custom">Specific days</option>
                </Select>
              )}
            </Field>
            {form.frequency === 'weekly' && (
              <Field label="Times per week">
                {(id) => (
                  <Select id={id} value={form.targetPerWeek} onChange={(e) => setForm({ ...form, targetPerWeek: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                      <option key={n} value={n}>
                        {n}× per week
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
            {form.frequency === 'custom' && (
              <div className="flex flex-wrap gap-1.5">
                {DAY_LABELS.map((d, i) => {
                  const on = form.daysOfWeek.includes(i);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setForm({ ...form, daysOfWeek: on ? form.daysOfWeek.filter((x) => x !== i) : [...form.daysOfWeek, i].sort() })}
                      className={cn('cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition', on ? 'bg-primary text-on-primary' : 'bg-surface-2 text-muted')}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            )}
            <ErrorNote error={error ? new Error(error) : null} />
          </div>
        )}
      </Modal>
    </div>
  );
}
