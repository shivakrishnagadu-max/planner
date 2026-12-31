/**
 * Habits as plain rows: a 7-day dot strip ending on `date`, and a check for that day.
 * No streak counters, percentages or charts — just whether you showed up.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Archive, ArchiveRestore, Check, Pencil, Plus, Repeat, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { isScheduledOn, type Habit } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { addDays, fmtDate, useToday } from '@/lib/dates';
import { Button, EmptyState, ErrorNote, Skeleton } from '@/components/ui';
import { celebrateVune } from '@/components/VuneCelebration';
import { cn } from '@/lib/cn';
import { HabitDialog, describeHabit } from './HabitDialog';

/** Yesterday was a planned day you missed, and today isn't done yet. Daily/custom habits only. */
function missedYesterday(h: Habit, date: string) {
  if (h.frequency === 'weekly' || h.doneDates.includes(date)) return false;
  const y = addDays(date, -1);
  return isScheduledOn(h, y) && h.createdAt.slice(0, 10) <= y && !h.doneDates.includes(y);
}

function HabitRow({ habit, date, today, manage, onToggle, onEdit, onArchive, onDelete }: {
  habit: Habit;
  date: string;
  today: string;
  manage: boolean;
  onToggle: (day: string, done: boolean) => void;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const done = new Set(habit.doneDates);
  const color = habit.color ?? 'var(--primary)';
  const days = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6));
  const doneOnDate = done.has(date);
  const nudge = !habit.archived && missedYesterday(habit, date);
  return (
    <li className={cn('flex flex-wrap items-center gap-3 py-3', habit.archived && 'opacity-60')}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-xl" style={{ background: `color-mix(in srgb, ${color} 18%, transparent)` }} aria-hidden>
        {habit.icon || '✨'}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{habit.name}</p>
        <p className="text-xs text-muted">{nudge ? <span className="font-medium text-primary">Back at it today?</span> : describeHabit(habit)}</p>
      </div>
      <div className="flex items-center gap-1" role="group" aria-label={`${habit.name}, last 7 days`}>
        {days.map((d) => {
          const isDone = done.has(d);
          const scheduled = isScheduledOn(habit, d) && habit.createdAt.slice(0, 10) <= d;
          const label = `${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}: ${isDone ? 'done' : scheduled ? 'not done' : 'not planned'}`;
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
                'h-4 w-4 cursor-pointer rounded-full border transition hover:scale-125 disabled:cursor-default disabled:hover:scale-100',
                isDone ? 'border-transparent' : 'border-border bg-surface-2',
                !scheduled && !isDone && 'opacity-30',
                d === date && 'ring-2 ring-primary ring-offset-1 ring-offset-surface',
              )}
              style={isDone ? { background: color } : undefined}
            />
          );
        })}
      </div>
      {!habit.archived && (
        <Button
          size="iconSm"
          variant={doneOnDate ? 'primary' : 'outline'}
          aria-pressed={doneOnDate}
          aria-label={doneOnDate ? `Undo ${habit.name}` : `Done: ${habit.name}`}
          onClick={() => onToggle(date, !doneOnDate)}
          style={doneOnDate ? { background: `color-mix(in srgb, ${color} 25%, var(--surface))`, borderColor: color } : undefined}
        >
          {doneOnDate ? (
            <motion.span key="done" initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', damping: 10, stiffness: 300 }} className="text-base leading-none" aria-hidden>
              {habit.icon || '✨'}
            </motion.span>
          ) : (
            <Check className="h-4 w-4" />
          )}
        </Button>
      )}
      {manage && (
        <div className="flex gap-0.5">
          <Button variant="ghost" size="iconSm" aria-label={`Edit ${habit.name}`} onClick={onEdit}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="iconSm" aria-label={habit.archived ? `Restore ${habit.name}` : `Archive ${habit.name}`} onClick={onArchive}>
            {habit.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
          </Button>
          {habit.archived && (
            <Button variant="ghost" size="iconSm" aria-label={`Delete ${habit.name}`} onClick={onDelete}>
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/** Habit rows for `date`. `manage` adds add/edit/archive controls (the Track page). */
export function HabitList({ date, manage = false, archived = false }: { date: string; manage?: boolean; archived?: boolean }) {
  const today = useToday();
  const invalidate = useInvalidate();
  const [editing, setEditing] = useState<Habit | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const from = addDays(date, -6);
  const habits = useQuery({
    queryKey: [...qk.habits(from, date), archived ? 'archived' : 'active'],
    queryFn: () => api.get<Habit[]>(`/habits${qs({ from, to: date, archived: archived ? 'true' : 'false' })}`),
  });
  const refresh = () => invalidate(['habits']);
  const toggle = useMutation({
    mutationFn: (v: { id: string; date: string; done: boolean }) => api.post(`/habits/${v.id}/logs`, { date: v.date, done: v.done }),
    onSuccess: (_d, v) => { refresh(); if (v.done) celebrateVune('Lit!'); },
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
  const openNew = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  if (habits.isLoading) return <Skeleton className="h-32" />;
  const list = habits.data ?? [];
  return (
    <div>
      <ErrorNote error={habits.error} />
      {list.length === 0 ? (
        <EmptyState
          icon={<Repeat className="h-6 w-6" />}
          title={archived ? 'No archived habits' : 'No habits yet'}
          text={archived ? undefined : 'Start with one small thing — a glass of water after waking up.'}
          action={
            archived ? undefined : manage ? (
              <Button size="sm" onClick={openNew}>
                <Plus className="h-4 w-4" /> Add a habit
              </Button>
            ) : (
              <Link to="/track" className="text-sm font-semibold text-primary">
                Add one in Track
              </Link>
            )
          }
        />
      ) : (
        <ul className="divide-y divide-border">
          {list.map((h) => (
            <HabitRow
              key={h.id}
              habit={h}
              date={date}
              today={today}
              manage={manage}
              onToggle={(day, done) => toggle.mutate({ id: h.id, date: day, done })}
              onEdit={() => {
                setEditing(h);
                setDialogOpen(true);
              }}
              onArchive={() => archive.mutate(h)}
              onDelete={() => confirm(`Delete “${h.name}” and its history?`) && remove.mutate(h.id)}
            />
          ))}
        </ul>
      )}
      {manage && !archived && list.length > 0 && (
        <Button size="sm" variant="ghost" className="mt-2" onClick={openNew}>
          <Plus className="h-4 w-4" /> Add a habit
        </Button>
      )}
      <HabitDialog open={dialogOpen} habit={editing} onClose={() => setDialogOpen(false)} />
    </div>
  );
}

/** For the Today page: the habit rows for that day, no management controls. */
export function TodayHabits({ date }: { date: string }) {
  return <HabitList date={date} />;
}
