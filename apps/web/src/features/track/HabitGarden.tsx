/**
 * Habits & hobbies as big, friendly tiles. Ticking a day pops the habit's emoji into that day's
 * bubble; the week reads as a row of little emoji. Hobby ideas add a new hobby in one tap.
 * No streak counters or percentages — just whether you showed up.
 */
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Archive, ArchiveRestore, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { isScheduledOn, type Habit } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { addDays, fmtDate, useToday } from '@/lib/dates';
import { Skeleton, Switch } from '@/components/ui';
import { cn } from '@/lib/cn';
import { HabitDialog, describeHabit } from './HabitDialog';

/** One-tap hobby starters (added as "2× a week"; edit them afterwards). Only what you tap is created. */
const HOBBY_IDEAS = [
  { name: 'Read', icon: '📚', color: '#3b82f6' },
  { name: 'Paint', icon: '🎨', color: '#ec4899' },
  { name: 'Play guitar', icon: '🎸', color: '#f97316' },
  { name: 'Garden', icon: '🌱', color: '#22c55e' },
  { name: 'Cook something new', icon: '🍳', color: '#eab308' },
  { name: 'Journal', icon: '✍️', color: '#a855f7' },
  { name: 'Photo walk', icon: '📷', color: '#14b8a6' },
  { name: 'Play chess', icon: '♟️', color: '#64748b' },
  { name: 'Dance', icon: '💃', color: '#ef4444' },
  { name: 'Knit', icon: '🧶', color: '#f472b6' },
  { name: 'Puzzle', icon: '🧩', color: '#8b5cf6' },
  { name: 'Learn a language', icon: '🗣️', color: '#0ea5e9' },
];

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function missedYesterday(h: Habit, date: string) {
  if (h.frequency === 'weekly' || h.doneDates.includes(date)) return false;
  const y = addDays(date, -1);
  return isScheduledOn(h, y) && h.createdAt.slice(0, 10) <= y && !h.doneDates.includes(y);
}

function Burst({ color }: { color: string }) {
  return (
    <span className="pointer-events-none absolute inset-0" aria-hidden>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return (
          <motion.span
            key={i}
            className="absolute left-1/2 top-1/2 h-2 w-2 rounded-full"
            style={{ background: color }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{ x: Math.cos(a) * 44, y: Math.sin(a) * 44, opacity: 0, scale: 0.4 }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
          />
        );
      })}
    </span>
  );
}

function HabitTile({ habit, date, today, onToggle, onEdit, onArchive, onDelete }: { habit: Habit; date: string; today: string; onToggle: (day: string, done: boolean) => void; onEdit: () => void; onArchive: () => void; onDelete: () => void }) {
  const done = new Set(habit.doneDates);
  const color = habit.color ?? '#6366f1';
  const emoji = habit.icon || '✨';
  const days = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6));
  const doneOnDate = done.has(date);
  const [burst, setBurst] = useState(0);
  const nudge = !habit.archived && missedYesterday(habit, date);
  const weekDone = days.filter((d) => done.has(d)).length;

  return (
    <motion.li layout className={cn('relative flex flex-col overflow-hidden rounded-3xl border border-border p-4 shadow-sm', habit.archived && 'opacity-60')} style={{ background: `linear-gradient(160deg, color-mix(in srgb, ${color} 22%, var(--surface)), var(--surface) 70%)` }}>
      <div className="flex items-start gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-2xl shadow-sm" style={{ background: `color-mix(in srgb, ${color} 28%, var(--surface))` }} aria-hidden>
          {emoji}
        </span>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 font-display text-lg font-bold leading-tight">{habit.name}</p>
          <p className="text-xs text-muted">{nudge ? <span className="font-semibold text-primary">Back at it today?</span> : `${describeHabit(habit)} · ${weekDone} this week`}</p>
        </div>
        <div className="flex shrink-0">
          {!habit.archived && (
            <button onClick={onEdit} aria-label={`Edit ${habit.name}`} className="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text">
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
          <button onClick={onArchive} aria-label={habit.archived ? `Restore ${habit.name}` : `Archive ${habit.name}`} className="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text">
            {habit.archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
          </button>
          {habit.archived && (
            <button onClick={onDelete} aria-label={`Delete ${habit.name}`} className="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-danger">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* the week: done days show the habit's emoji */}
      <div className="mt-4 grid grid-cols-7 gap-1.5" role="group" aria-label={`${habit.name}, last 7 days`}>
        {days.map((d) => {
          const isDone = done.has(d);
          const scheduled = isScheduledOn(habit, d) && habit.createdAt.slice(0, 10) <= d;
          const label = `${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}: ${isDone ? 'done' : scheduled ? 'not done' : 'not planned'}`;
          const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
          return (
            <button
              key={d}
              type="button"
              disabled={d > today || habit.archived}
              onClick={() => onToggle(d, !isDone)}
              aria-pressed={isDone}
              aria-label={label}
              title={label}
              className={cn(
                'flex aspect-square cursor-pointer flex-col items-center justify-center rounded-xl border text-[11px] font-bold transition hover:scale-105 disabled:cursor-default disabled:hover:scale-100',
                isDone ? 'border-transparent' : 'border-dashed border-border bg-surface/60 text-muted',
                !scheduled && !isDone && 'opacity-40',
                d === date && !isDone && 'border-solid border-primary',
              )}
              style={isDone ? { background: `color-mix(in srgb, ${color} 30%, var(--surface))` } : undefined}
            >
              <AnimatePresence mode="popLayout">
                {isDone ? (
                  <motion.span key="e" className="text-lg leading-none" initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={{ type: 'spring', damping: 10, stiffness: 300 }}>
                    {emoji}
                  </motion.span>
                ) : (
                  <motion.span key="l" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                    {LETTERS[dow]}
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          );
        })}
      </div>

      {!habit.archived && (
        <motion.button
          whileTap={{ scale: 0.95 }}
          onClick={() => {
            if (!doneOnDate) setBurst((b) => b + 1);
            onToggle(date, !doneOnDate);
          }}
          aria-pressed={doneOnDate}
          aria-label={doneOnDate ? `Undo ${habit.name}` : `Done: ${habit.name}`}
          className={cn('relative mt-4 flex h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl text-sm font-bold transition', doneOnDate ? 'text-white shadow' : 'border-2 border-dashed bg-surface/50')}
          style={doneOnDate ? { background: color } : { borderColor: `color-mix(in srgb, ${color} 55%, transparent)`, color }}
        >
          {burst > 0 && <Burst key={burst} color={color} />}
          <motion.span key={String(doneOnDate)} initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ type: 'spring', damping: 9, stiffness: 320 }} className="text-xl leading-none">
            {doneOnDate ? emoji : '○'}
          </motion.span>
          {doneOnDate ? (date === today ? 'Done today!' : 'Done') : date === today ? 'Tick it off' : 'Mark done'}
        </motion.button>
      )}
    </motion.li>
  );
}

export function HabitGarden({ date }: { date: string }) {
  const today = useToday();
  const invalidate = useInvalidate();
  const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<Habit | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [showIdeas, setShowIdeas] = useState(false);
  const from = addDays(date, -6);
  const habits = useQuery({
    queryKey: [...qk.habits(from, date), archived ? 'archived' : 'active'],
    queryFn: () => api.get<Habit[]>(`/habits${qs({ from, to: date, archived: archived ? 'true' : 'false' })}`),
  });
  const refresh = () => invalidate(['habits']);
  const onErr = (e: unknown) => toast.error((e as Error).message);
  const toggle = useMutation({ mutationFn: (v: { id: string; date: string; done: boolean }) => api.post(`/habits/${v.id}/logs`, { date: v.date, done: v.done }), onSuccess: refresh, onError: onErr });
  const archive = useMutation({
    mutationFn: (h: Habit) => api.put(`/habits/${h.id}`, { archived: !h.archived }),
    onSuccess: (_d, h) => {
      refresh();
      toast.success(h.archived ? 'Restored' : 'Archived — find it under “Archived”');
    },
    onError: onErr,
  });
  const remove = useMutation({ mutationFn: (id: string) => api.del(`/habits/${id}`), onSuccess: refresh, onError: onErr });
  const addIdea = useMutation({
    mutationFn: (i: (typeof HOBBY_IDEAS)[number]) => api.post('/habits', { name: i.name, icon: i.icon, color: i.color, frequency: 'weekly', targetPerWeek: 2 }),
    onSuccess: (_d, i) => {
      refresh();
      toast.success(`${i.icon} ${i.name} added — 2× a week. Tap ✏️ to change.`);
    },
    onError: onErr,
  });

  const list = habits.data ?? [];
  const names = new Set(list.map((h) => h.name.toLowerCase()));
  const ideas = HOBBY_IDEAS.filter((i) => !names.has(i.name.toLowerCase()));
  const doneToday = list.filter((h) => h.doneDates.includes(date)).length;

  return (
    <section aria-labelledby="habits-title">
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h2 id="habits-title" className="font-display text-2xl font-bold">
            Habits & hobbies
          </h2>
          <p className="text-sm text-muted">{!archived && list.length ? `${doneToday} of ${list.length} ticked ${date === today ? 'today' : 'that day'}` : 'Small things, often.'}</p>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted">
          Archived
          <Switch checked={archived} onChange={setArchived} label="Show archived habits" />
        </label>
      </div>

      {habits.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-56 rounded-3xl" />
          ))}
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence>
            {list.map((h) => (
              <HabitTile
                key={h.id}
                habit={h}
                date={date}
                today={today}
                onToggle={(day, done) => toggle.mutate({ id: h.id, date: day, done })}
                onEdit={() => {
                  setEditing(h);
                  setDialogOpen(true);
                }}
                onArchive={() => archive.mutate(h)}
                onDelete={() => confirm(`Delete “${h.name}” and its history?`) && remove.mutate(h.id)}
              />
            ))}
          </AnimatePresence>
          {!archived && (
            <li className="flex min-h-56 flex-col gap-3 rounded-3xl border-2 border-dashed border-border p-4">
              <button
                onClick={() => {
                  setEditing(null);
                  setDialogOpen(true);
                }}
                className="flex flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl text-center hover:bg-surface-2"
              >
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary-soft text-primary">
                  <Plus className="h-6 w-6" />
                </span>
                <span className="font-display text-lg font-bold">New habit or hobby</span>
                <span className="text-xs text-muted">Anything you'd like to do more often</span>
              </button>
              {ideas.length > 0 && (
                <button onClick={() => setShowIdeas((s) => !s)} className="flex cursor-pointer items-center justify-center gap-1 text-xs font-semibold text-primary">
                  <Sparkles className="h-3.5 w-3.5" /> {showIdeas ? 'Hide hobby ideas' : 'Need an idea?'}
                </button>
              )}
            </li>
          )}
          {list.length === 0 && archived && <li className="text-sm text-muted">No archived habits.</li>}
        </ul>
      )}

      <AnimatePresence>
        {showIdeas && !archived && ideas.length > 0 && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mt-4 overflow-hidden">
            <p className="mb-2 text-sm font-semibold">Hobby ideas — tap to add (2× a week)</p>
            <div className="flex flex-wrap gap-2">
              {ideas.map((i) => (
                <motion.button
                  key={i.name}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.92 }}
                  disabled={addIdea.isPending}
                  onClick={() => addIdea.mutate(i)}
                  className="flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold disabled:opacity-60"
                  style={{ borderColor: `color-mix(in srgb, ${i.color} 50%, transparent)`, background: `color-mix(in srgb, ${i.color} 12%, var(--surface))` }}
                >
                  <span aria-hidden>{i.icon}</span> {i.name}
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <HabitDialog open={dialogOpen} habit={editing} onClose={() => setDialogOpen(false)} />
    </section>
  );
}
