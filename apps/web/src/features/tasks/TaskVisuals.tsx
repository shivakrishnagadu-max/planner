/**
 * Tasks visuals.
 *   FrogHero   — the top must-do gets the big card ("eat that frog"): one satisfying tick.
 *   FrogHint   — when nothing is starred yet, a nudge to pick today's frog.
 *   DoneGarden — every task finished today plants a flower; the garden starts fresh each morning.
 */
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router';
import { Bell, Check, Star, Target } from 'lucide-react';
import { toast } from 'sonner';
import { localDate, type Task } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate, useMe } from '@/hooks/useMe';
import { useTimeZone, useToday } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { soft } from '../money/MoneyVisuals';
import { fmtDue } from './WhenPicker';
import { ShrinkSheet, shrinkableTask } from '../atomic/ShrinkSheet';
import { FullTask, ShrinkPill, TaskMenu, useFinishTask, wantsShrink } from '../atomic/taskActions';

function Frog({ hop }: { hop: boolean }) {
  const reduce = useReducedMotion();
  return (
    <motion.svg
      viewBox="0 0 64 56"
      className="h-16 w-16 shrink-0 drop-shadow-sm"
      aria-hidden
      animate={hop && !reduce ? { y: [0, -26, 0], rotate: [0, -12, 0], scale: [1, 1.1, 1] } : reduce ? undefined : { y: [0, -2, 0] }}
      transition={hop ? { duration: 0.7, ease: 'easeOut' } : { duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
    >
      <ellipse cx="32" cy="38" rx="24" ry="15" fill="#5cc96b" />
      <ellipse cx="32" cy="42" rx="15" ry="8" fill="#a6eaa0" />
      <circle cx="19" cy="20" r="9" fill="#5cc96b" />
      <circle cx="45" cy="20" r="9" fill="#5cc96b" />
      <circle cx="19" cy="20" r="5" fill="#fff" />
      <circle cx="45" cy="20" r="5" fill="#fff" />
      <circle cx={hop ? 19 : 20} cy={hop ? 18 : 21} r="2.6" fill="#1d2b1f" />
      <circle cx={hop ? 45 : 46} cy={hop ? 18 : 21} r="2.6" fill="#1d2b1f" />
      <path d={hop ? 'M22 33 Q32 42 42 33' : 'M24 34 Q32 39 40 34'} stroke="#1d2b1f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <circle cx="16" cy="33" r="2.6" fill="#ff9eb5" opacity="0.7" />
      <circle cx="48" cy="33" r="2.6" fill="#ff9eb5" opacity="0.7" />
      <ellipse cx="12" cy="51" rx="8" ry="3.5" fill="#4bb35a" />
      <ellipse cx="52" cy="51" rx="8" ry="3.5" fill="#4bb35a" />
    </motion.svg>
  );
}

export function FrogHero({ task, others, onOpen }: { task: Task; others: number; onOpen: () => void }) {
  const tz = useTimeZone();
  const today = useToday();
  const dayEnd = useMe().data?.preferences.dayEnd ?? '22:00';
  const invalidate = useInvalidate();
  const [hop, setHop] = useState(false);
  const { finish, refresh } = useFinishTask();
  const [shrink, setShrink] = useState(false);
  const overdue = task.dueAt && new Date(task.dueAt) < new Date();

  const eat = async () => {
    setHop(true);
    try {
      const saved = await finish(task.id);
      if (!saved.isShrunk) toast.success(`🐸 Frog eaten: “${task.title}”. The rest of the day is lighter.`);
      setTimeout(refresh, 650);
    } catch (e) {
      setHop(false);
      toast.error((e as Error).message);
    }
  };
  const unstar = async () => {
    try {
      await api.put(`/tasks/${task.id}`, { isTopPriority: false });
      invalidate(['tasks']);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <motion.section
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      aria-label="Today's frog"
      className="relative rounded-3xl border border-border p-4 shadow-sm sm:p-5"
      style={{ background: `linear-gradient(140deg, ${soft('#5cc96b', 30)}, ${soft('#a6eaa0', 12)})` }}
    >
      {/* lily pad */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
        <div className="absolute -bottom-10 -right-8 h-36 w-36 rounded-full opacity-40" style={{ background: 'radial-gradient(circle at 40% 40%, #7fd88a, #3f9f4d)' }} />
      </div>
      <div className="relative flex items-center gap-4">
        <Frog hop={hop} />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wide" style={{ color: '#2f8a3d' }}>
            Eat the frog first
          </p>
          <button onClick={onOpen} className="block max-w-full cursor-pointer text-left">
            <h3 className={cn('font-display text-xl font-bold leading-snug sm:text-2xl', hop && 'text-muted line-through')}>{task.title}</h3>
          </button>
          <FullTask task={task} />
          <p className={cn('mt-0.5 flex flex-wrap items-center gap-x-2 text-xs', 'text-muted')}>
            {task.remind && <Bell className="h-3 w-3" aria-label="Reminder on" />}
            {task.dueAt ? `${overdue ? 'Carried over · ' : ''}${fmtDue(task.dueAt, tz, today, dayEnd)}` : 'The one thing that makes today a good day'}
            {others > 0 && <span className="text-muted">· then {others} more must-do{others === 1 ? '' : 's'}</span>}
          </p>
          {!hop && (
            <Link
              to={`/focus?task=${task.id}`}
              aria-label={`Focus on “${task.title}”`}
              className="mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-white shadow-sm hover:brightness-110"
              style={{ background: '#2f8a3d' }}
            >
              <Target className="h-3.5 w-3.5" /> Focus on it
            </Link>
          )}
          {!hop && wantsShrink(task) && <ShrinkPill className="mt-2 block" onClick={() => setShrink(true)} />}
          {shrink && <ShrinkSheet item={shrinkableTask(task)} onClose={() => setShrink(false)} />}
        </div>
        <div className="flex shrink-0 flex-col items-center gap-1">
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={eat}
            disabled={hop}
            aria-label={`Complete “${task.title}”`}
            className="grid h-14 w-14 cursor-pointer place-items-center rounded-full border-4 border-white/70 text-white shadow-md disabled:cursor-default"
            style={{ background: hop ? '#2f8a3d' : '#4bb35a' }}
          >
            <Check className="h-7 w-7" strokeWidth={3} />
          </motion.button>
          <button onClick={unstar} className="cursor-pointer text-[11px] text-muted hover:text-text" aria-label={`Unstar “${task.title}”`}>
            not today
          </button>
          {!hop && <TaskMenu task={task} onShrink={() => setShrink(true)} />}
        </div>
      </div>
    </motion.section>
  );
}

export function FrogHint() {
  return (
    <p className="flex items-center gap-2 rounded-2xl border border-dashed border-border px-4 py-3 text-sm text-muted">
      <span aria-hidden className="text-xl">
        🐸
      </span>
      <span>
        Pick today's frog: tap <Star className="inline h-4 w-4 -translate-y-px" aria-label="star" /> on the one task that would make today a good day.
      </span>
    </p>
  );
}

// ---------------------------------------------------------------- garden
const PETALS = ['#ff8fab', '#ffb347', '#b39dff', '#6ec6ff', '#ff6f91', '#ffd166', '#7ee0b5', '#f497da'];
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const MAX_FLOWERS = 12;

function Flower({ seed, x, delay }: { seed: string; x: number; delay: number }) {
  const reduce = useReducedMotion();
  const h = hash(seed);
  const color = PETALS[h % PETALS.length]!;
  const stem = 34 + (h % 4) * 7;
  const kind = (h >>> 3) % 3; // daisy, tulip, round
  const headY = 78 - stem;
  return (
    <motion.g
      initial={reduce ? false : { scaleY: 0, opacity: 0 }}
      animate={{ scaleY: 1, opacity: 1 }}
      exit={{ scaleY: 0, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 140, damping: 13, delay }}
      style={{ originX: 0.5, originY: 1, transformBox: 'fill-box' }}
    >
      <motion.g
        animate={reduce ? undefined : { rotate: [-2, 2, -2] }}
        transition={{ duration: 3 + (h % 3), repeat: Infinity, ease: 'easeInOut' }}
        style={{ originX: 0.5, originY: 1, transformBox: 'fill-box' }}
      >
        <path d={`M${x} 78 Q${x - 3} ${78 - stem / 2} ${x} ${headY}`} stroke="#4bb35a" strokeWidth="2.4" fill="none" />
        <path d={`M${x} ${78 - stem / 3} q-9 -2 -10 -9 q8 0 10 9`} fill="#5cc96b" />
        {kind === 0 && (
          <g>
            {[0, 72, 144, 216, 288].map((a) => (
              <ellipse key={a} cx={x} cy={headY - 6} rx={4} ry={6.5} fill={color} transform={`rotate(${a} ${x} ${headY})`} />
            ))}
            <circle cx={x} cy={headY} r={3.6} fill="#ffd166" />
          </g>
        )}
        {kind === 1 && <path d={`M${x - 7} ${headY - 2} L${x - 7} ${headY - 13} L${x - 3.5} ${headY - 8} L${x} ${headY - 14} L${x + 3.5} ${headY - 8} L${x + 7} ${headY - 13} L${x + 7} ${headY - 2} Q${x} ${headY + 5} ${x - 7} ${headY - 2} Z`} fill={color} />}
        {kind === 2 && (
          <g>
            <circle cx={x} cy={headY - 3} r={7.5} fill={color} />
            <circle cx={x - 2} cy={headY - 5} r={2.4} fill="#fff" opacity={0.55} />
          </g>
        )}
      </motion.g>
    </motion.g>
  );
}

export function DoneGarden() {
  const tz = useTimeZone();
  const today = useToday();
  const tasks = useQuery({
    queryKey: qk.tasks({ status: 'completed', date: today, scope: 'garden' }),
    queryFn: () => api.get<Task[]>(`/tasks${qs({ status: 'completed', date: today, pageSize: 200 })}`),
  });
  const done = useMemo(
    () => (tasks.data ?? []).filter((t) => t.completedAt && localDate(new Date(t.completedAt), tz) === today).sort((a, b) => a.completedAt!.localeCompare(b.completedAt!)),
    [tasks.data, tz, today],
  );
  const shown = done.slice(0, MAX_FLOWERS);
  const W = 260;
  const gap = W / (Math.max(shown.length, 6) + 1);

  return (
    <section
      aria-label="Done today garden"
      className="overflow-hidden rounded-3xl border border-border shadow-sm"
      style={{ background: `linear-gradient(180deg, ${soft('#6ec6ff', 18)}, ${soft('#a6eaa0', 18)})` }}
    >
      <div className="flex items-baseline justify-between gap-2 px-4 pt-3">
        <h3 className="font-display text-sm font-bold">Done today</h3>
        <p className="text-xs text-muted" aria-live="polite">
          {done.length === 0 ? 'Finish a task and a flower grows here' : `${done.length} thing${done.length === 1 ? '' : 's'} done${done.length > MAX_FLOWERS ? ` · ${MAX_FLOWERS} flowers shown` : ''}`}
        </p>
      </div>
      <svg viewBox={`0 0 ${W} 92`} className="block w-full" role="img" aria-label={done.length ? `Garden of ${done.length} finished task${done.length === 1 ? '' : 's'}: ${done.map((t) => t.title).join(', ')}` : 'Empty garden'}>
        <path d={`M0 80 Q${W / 4} 72 ${W / 2} 78 T${W} 76 L${W} 92 L0 92 Z`} fill="#7a5a3a" opacity="0.35" />
        <path d={`M0 80 Q${W / 4} 72 ${W / 2} 78 T${W} 76`} stroke="#4bb35a" strokeWidth="3" fill="none" opacity="0.6" />
        {!done.length &&
          [0.2, 0.4, 0.6, 0.8].map((f) => <ellipse key={f} cx={W * f} cy={79} rx={3} ry={1.8} fill="#7a5a3a" opacity={0.5} />)}
        <AnimatePresence>
          {shown.map((t, i) => (
            <g key={t.id}>
              <title>{t.title}</title>
              <Flower seed={t.id} x={gap * (i + 1)} delay={i * 0.06} />
            </g>
          ))}
        </AnimatePresence>
      </svg>
      <p className="px-4 pb-3 text-[11px] text-muted">The garden starts fresh every morning — no streaks to keep.</p>
    </section>
  );
}
