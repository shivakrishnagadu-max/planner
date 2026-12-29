/**
 * Habits & hobbies as a compact list: one row per habit, showing this week from Monday to Sunday.
 * Ticking a day pops the habit's emoji into that day's circle; tap the name (or the calendar) for
 * the whole month. Hobby ideas add a new hobby in one tap.
 * No streak counters or percentages — just whether you showed up. After one missed day, today's
 * circle glows softly; once ticked, a small bridge joins the two ("never miss twice").
 */
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Archive, ArchiveRestore, CalendarDays, Check, ChevronLeft, ChevronRight, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { RHYTHM_DAYS, cueLabel, isScheduledOn, weekStart, type Habit } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { addDays, fmtDate, monthMatrix, useTimeZone, useToday } from '@/lib/dates';
import { Skeleton, Switch } from '@/components/ui';
import { celebrateVune } from '@/components/VuneCelebration';
import { cn } from '@/lib/cn';
import { HabitDialog, describeHabit } from './HabitDialog';
import { habitLucide } from './habitIcons';
import { celebrate, rhythmOf } from '../atomic/local';
import { play } from '../focus/sounds';

/** One-tap hobby starters (added as "2× a week"; edit them afterwards). Only what you tap is created. */
const HOBBY_IDEAS = [
  { name: 'Read', icon: '📚', color: '#7c3aed' },
  { name: 'Paint', icon: '🎨', color: '#ec4899' },
  { name: 'Play guitar', icon: '🎸', color: '#f97316' },
  { name: 'Garden', icon: '🌱', color: '#22c55e' },
  { name: 'Cook something new', icon: '🍳', color: '#eab308' },
  { name: 'Journal', icon: '✍️', color: '#a855f7' },
  { name: 'Photo walk', icon: '📷', color: '#14b8a6' },
  { name: 'Play chess', icon: '♟️', color: '#64748b' },
  { name: 'Dance', icon: '💃', color: '#f59e0b' },
  { name: 'Knit', icon: '🧶', color: '#f472b6' },
  { name: 'Puzzle', icon: '🧩', color: '#8b5cf6' },
  { name: 'Learn a language', icon: '🗣️', color: '#0ea5e9' },
];

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WEEK_HEAD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function Burst({ color }: { color: string }) {
  return (
    <span className="pointer-events-none absolute inset-0" aria-hidden>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return (
          <motion.span
            key={i}
            className="absolute left-1/2 top-1/2 -ml-1 -mt-1 h-2 w-2 rounded-full"
            style={{ background: color }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{ x: Math.cos(a) * 30, y: Math.sin(a) * 30, opacity: 0, scale: 0.4 }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
          />
        );
      })}
    </span>
  );
}

/** The habit's whole month: done days show its emoji; past days can be ticked or unticked. */
function HabitMonth({ habit, today, onToggle }: { habit: Habit; today: string; onToggle: (day: string, done: boolean) => void }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [y, m] = month.split('-').map(Number);
  const days = monthMatrix(y!, m!);
  const first = `${month}-01`;
  const last = addDays(`${m === 12 ? y! + 1 : y}-${String(m === 12 ? 1 : m! + 1).padStart(2, '0')}-01`, -1);
  const q = useQuery({
    queryKey: [...qk.habits(first, last), 'month'],
    queryFn: () => api.get<Habit[]>(`/habits${qs({ from: first, to: last, archived: habit.archived ? 'true' : 'false' })}`),
  });
  const done = new Set(q.data?.find((h) => h.id === habit.id)?.doneDates ?? []);
  const color = habit.color ?? '#6366f1';
  const emoji = habit.icon || '✨';
  const inMonth = (d: string) => d.startsWith(month);
  const planned = days.filter((d) => inMonth(d) && d <= today && isScheduledOn(habit, d) && habit.createdAt.slice(0, 10) <= d);
  const count = days.filter((d) => inMonth(d) && done.has(d)).length;
  const shift = (n: number) => {
    const d = new Date(Date.UTC(y!, m! - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  // Trim the trailing week if it's entirely next month.
  const rows = days.slice(35).some(inMonth) ? days : days.slice(0, 35);

  return (
    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="order-last w-full basis-full overflow-hidden">
      <div className="mt-1 rounded-2xl border border-border bg-surface-2/60 p-3 sm:ml-[3.25rem]">
        <div className="mb-2 flex items-center gap-2">
          <button onClick={() => shift(-1)} aria-label="Previous month" className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg hover:bg-surface">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <p className="min-w-0 flex-1 text-center text-sm font-bold">{fmtDate(first, { month: 'long', year: 'numeric' })}</p>
          <button
            onClick={() => shift(1)}
            disabled={month >= today.slice(0, 7)}
            aria-label="Next month"
            className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg hover:bg-surface disabled:cursor-default disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-muted">
          {WEEK_HEAD.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1" role="group" aria-label={`${habit.name}, ${fmtDate(first, { month: 'long', year: 'numeric' })}`}>
          {rows.map((d) => {
            const isDone = done.has(d);
            const scheduled = isScheduledOn(habit, d) && habit.createdAt.slice(0, 10) <= d;
            const label = `${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}: ${isDone ? 'done' : scheduled ? 'not done' : 'not planned'}`;
            if (!inMonth(d)) return <span key={d} />;
            return (
              <button
                key={d}
                type="button"
                disabled={d > today || habit.archived || q.isLoading}
                onClick={() => onToggle(d, !isDone)}
                aria-pressed={isDone}
                aria-label={label}
                title={label}
                className={cn(
                  'mx-auto grid aspect-square w-full max-w-10 cursor-pointer place-items-center rounded-full border text-[11px] font-semibold transition hover:scale-105 disabled:cursor-default disabled:hover:scale-100',
                  isDone ? 'border-transparent' : 'border-dashed border-border bg-surface/70 text-muted',
                  !scheduled && !isDone && 'opacity-40',
                  d > today && 'opacity-30',
                  d === today && !isDone && 'border-solid border-primary text-primary',
                )}
                style={
                  isDone
                    ? {
                        background: `color-mix(in srgb, ${color} 30%, var(--surface))`,
                      }
                    : undefined
                }
              >
                {isDone ? <span className="text-sm leading-none">{emoji}</span> : Number(d.slice(8))}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-center text-xs text-muted">
          {q.isLoading ? 'Loading…' : `${count} day${count === 1 ? '' : 's'} this month${habit.frequency !== 'weekly' && planned.length ? ` · ${planned.length} planned so far` : ''}`}
        </p>
      </div>
    </motion.div>
  );
}

/** One habit as a list row: emoji · name · this week (Mon–Sun) · a round tick button; the month opens below. */
function HabitRow({
  habit,
  date,
  today,
  onToggle,
  onEdit,
  onArchive,
  onDelete,
}: {
  habit: Habit;
  date: string;
  today: string;
  onToggle: (day: string, done: boolean, saved?: () => void) => void;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const done = new Set(habit.doneDates);
  const color = habit.color ?? '#6366f1';
  const emoji = habit.icon || '✨';
  const monday = weekStart(date);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const [showMonth, setShowMonth] = useState(false);
  const doneOnDate = done.has(date);
  const [burst, setBurst] = useState(0);
  const tz = useTimeZone();
  const cue = cueLabel(habit);
  const rhythm = rhythmOf(habit, date, tz);
  const missedOnce = !habit.archived && rhythm.state === 'missed_yesterday_only' ? rhythm.missed : null;
  const glow = missedOnce && !doneOnDate;
  /** Columns the bridge joins; -1 = the missed day was last week, so it comes in from the edge. */
  const bridge = missedOnce && doneOnDate ? { from: days.indexOf(missedOnce), to: days.indexOf(date) } : null;
  const weekDone = days.filter((d) => done.has(d)).length;
  const toggleToday = () => {
    if (!doneOnDate) setBurst((b) => b + 1);
    onToggle(date, !doneOnDate, glow && date === today ? () => {
      play('chime');
      celebrate('bounced', 'Missed yesterday? Handled today.');
    } : undefined);
  };

  return (
    <motion.li
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, height: 0 }}
      className={cn('relative flex flex-wrap items-center gap-x-3 gap-y-2 py-3 pl-4 pr-3 transition-colors sm:pr-4', !showMonth && 'sm:flex-nowrap', habit.archived && 'opacity-60')}
      style={doneOnDate ? { background: `color-mix(in srgb, ${color} 10%, transparent)` } : undefined}
    >
      {/* colour edge */}
      <span aria-hidden className="absolute inset-y-2 left-0 w-1 rounded-r-full" style={{ background: color }} />
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${color} 18%, var(--surface))` }} aria-hidden>
        {(() => { const Icon = habitLucide(emoji); return <Icon className="h-[14px] w-[14px] text-muted" strokeWidth={1.75} />; })()}
      </span>
      <button onClick={() => setShowMonth((v) => !v)} aria-expanded={showMonth} title="Show the month" className="min-w-0 flex-1 cursor-pointer text-left">
        <p className="truncate font-semibold leading-tight">{habit.name}</p>
        <p className="truncate text-xs text-muted">{cue ? (habit.frequency === 'daily' ? cue : `${cue} · ${describeHabit(habit)}`) : `${describeHabit(habit)} · ${weekDone} this week`}</p>
        {habit.isShrunk && <p className="truncate text-xs text-muted">Full habit: {habit.originalName}</p>}
      </button>

      {/* the week: done days show the habit's emoji (below the name on phones) */}
      <div className="order-last w-full pl-[3.25rem] sm:order-none sm:w-auto sm:pl-0" role="group" aria-label={`${habit.name}, this week`}>
        <div className="relative flex justify-between gap-1">
        {bridge && (
          <span
            aria-hidden
            data-testid="bounce-bridge"
            className="pointer-events-none absolute top-full h-2 rounded-b-full border-2 border-t-0 border-[#C4B5FD]"
            style={
              // Circles are 32px wide and evenly spread, so their centres run from 16px to 100% - 16px.
              bridge.from < 0
                ? { left: 0, width: `calc(16px + (100% - 32px) * ${bridge.to / 6})`, borderLeft: 0, borderBottomLeftRadius: 0 }
                : { left: `calc(16px + (100% - 32px) * ${bridge.from / 6})`, width: `calc((100% - 32px) * ${(bridge.to - bridge.from) / 6})` }
            }
          />
        )}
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
              onClick={() => (d === date ? toggleToday() : onToggle(d, !isDone))}
              aria-pressed={isDone}
              aria-label={label}
              title={label}
              className={cn(
                'grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full border text-[10px] font-bold transition hover:scale-110 disabled:cursor-default disabled:hover:scale-100',
                isDone ? 'border-transparent' : 'border-dashed border-border bg-surface/60 text-muted',
                !scheduled && !isDone && 'opacity-40',
                d === date && !isDone && 'border-solid border-primary',
                d > today && 'opacity-30',
                !isDone && d === missedOnce && 'border-solid',
                glow && d === date && 'bounce-halo',
              )}
              style={isDone ? { background: `color-mix(in srgb, ${color} 30%, var(--surface))` } : undefined}
            >
              <AnimatePresence mode="popLayout">
                {isDone ? (
                  <motion.span key="e" className="text-sm leading-none" initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={{ type: 'spring', damping: 10, stiffness: 300 }}>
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
      </div>

      {!habit.archived && (
        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={toggleToday}
          aria-pressed={doneOnDate}
          aria-label={doneOnDate ? `Undo ${habit.name}` : `Done: ${habit.name}`}
          title={doneOnDate ? 'Done — tap to undo' : date === today ? 'Tick it off' : 'Mark done'}
          className={cn('relative grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full transition', doneOnDate ? 'text-white shadow' : 'border-2 border-dashed bg-surface/50')}
          style={doneOnDate ? { background: color } : { borderColor: `color-mix(in srgb, ${color} 60%, transparent)`, color }}
        >
          {burst > 0 && <Burst key={burst} color={color} />}
          <motion.span key={String(doneOnDate)} initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ type: 'spring', damping: 9, stiffness: 320 }} className="grid place-items-center text-lg leading-none">
            {doneOnDate ? emoji : <Check className="h-5 w-5" strokeWidth={2.5} />}
          </motion.span>
        </motion.button>
      )}

      <div className="flex shrink-0">
        <button
          onClick={() => setShowMonth((v) => !v)}
          aria-pressed={showMonth}
          aria-label={`${showMonth ? 'Hide' : 'Show'} the month for ${habit.name}`}
          title="Month view"
          className={cn('cursor-pointer rounded-lg p-1.5 hover:bg-surface-2 hover:text-text', showMonth ? 'text-primary' : 'text-muted')}
        >
          <CalendarDays className="h-3.5 w-3.5" />
        </button>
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
      <AnimatePresence initial={false}>{showMonth && <HabitMonth key="month" habit={habit} today={today} onToggle={onToggle} />}</AnimatePresence>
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
  // This week, Monday to Sunday (days after today stay empty), plus the days before that tell the rhythm.
  const from = addDays(weekStart(date), -RHYTHM_DAYS);
  const to = addDays(weekStart(date), 6);
  const habits = useQuery({
    queryKey: [...qk.habits(from, to), archived ? 'archived' : 'active'],
    queryFn: () => api.get<Habit[]>(`/habits${qs({ from, to, archived: archived ? 'true' : 'false' })}`),
  });
  const refresh = () => invalidate(['habits'], ['diary']);
  const onErr = (e: unknown) => toast.error((e as Error).message);
  const toggle = useMutation({ mutationFn: (v: { id: string; date: string; done: boolean }) => api.post(`/habits/${v.id}/logs`, { date: v.date, done: v.done }), onSuccess: (_d, v) => { refresh(); if (v.done) celebrateVune('Lit!'); }, onError: onErr });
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
        <div className="card divide-y divide-border overflow-hidden p-0">
          {[0, 1, 2].map((i) => (
            <div key={i} className="p-3">
              <Skeleton className="h-10" />
            </div>
          ))}
        </div>
      ) : (
        <ul className="card divide-y divide-border overflow-hidden p-0">
          <AnimatePresence initial={false}>
            {list.map((h) => (
              <HabitRow
                key={h.id}
                habit={h}
                date={date}
                today={today}
                onToggle={(day, done, saved) => toggle.mutate({ id: h.id, date: day, done }, { onSuccess: saved })}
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
            <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 pl-4 pr-3 sm:pr-4">
              <button
                onClick={() => {
                  setEditing(null);
                  setDialogOpen(true);
                }}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl py-0.5 text-left hover:text-primary"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-2 border-dashed border-border text-primary">
                  <Plus className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold">New habit or hobby</span>
                  <span className="block truncate text-xs text-muted">Anything you'd like to do more often</span>
                </span>
              </button>
              {ideas.length > 0 && (
                <button onClick={() => setShowIdeas((s) => !s)} className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary">
                  <Sparkles className="h-3.5 w-3.5" /> {showIdeas ? 'Hide ideas' : 'Need an idea?'}
                </button>
              )}
            </li>
          )}
          {list.length === 0 && archived && <li className="px-4 py-3 text-sm text-muted">No archived habits.</li>}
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
