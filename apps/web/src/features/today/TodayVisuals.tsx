/**
 * Today page visuals. Everything is drawn from real data and the real clock:
 *   LiveSky        — the banner is the sky right now (dawn, day, dusk, night); the sun or moon
 *                    moves along an arc with the time.
 *   TrainLine      — the day's timed plans are stations; a little train sits at "now", with a
 *                    countdown to the next stop.
 *   DiyaRow        — today's habits as diyas that light when done, grouped by the moment they belong
 *                    to. A gentle nudge appears after one missed day, and a smaller step after two.
 *   EveningCard    — "How was today?": mood, what got done, one line, and Close the day.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { BookHeart, Moon, Sun, Sunrise } from 'lucide-react';
import { toast } from 'sonner';
import { DAY_PERIOD_LABEL, RHYTHM_DAYS, cueLabel, isScheduledOn, toWallClock, type DayPeriod, type DiaryDay, type Habit } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { addDays, fmtTime, useTimeZone } from '@/lib/dates';
import { Button, Card, CardHeader, Input, Skeleton } from '@/components/ui';
import { celebrateVune } from '@/components/VuneCelebration';
import { cn } from '@/lib/cn';
import { MOODS } from '@/features/track';
import { MoodFriend } from '@/features/track/MoodFriend';
import { celebrate, keepAsIs, markTipSeen, rhythmOf, useChoices } from '../atomic/local';
import { ShrinkSheet, shrinkableHabit, type Shrinkable } from '../atomic/ShrinkSheet';
import { VunePose } from '../atomic/Vune';
import { play } from '../focus/sounds';

export type DayMode = DayPeriod;
/** Morning 4:00–11:59, day 12:00–16:59, evening 17:00–3:59. */
export const modeFor = (hour: number): DayMode => (hour >= 4 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'day' : 'evening');

/** The time now, refreshed every minute (for the sky, the train and the mode). */
export function useNow(everyMs = 60_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  return now;
}

// ---------------------------------------------------------------- sky
const lerp = (a: string, b: string, t: number) => {
  const pa = a.match(/\w\w/g)!.map((h) => parseInt(h, 16));
  const pb = b.match(/\w\w/g)!.map((h) => parseInt(h, 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i]! - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
/** Sky colours (top, bottom) through the day, keyed by hour. */
const SKY: [number, string, string][] = [
  [0, '0b1026', '1f2a5a'],
  [4.5, '1b2350', '4b3f78'],
  [6, '6a6fb5', 'f6a97a'],
  [7.5, '7cb3f0', 'fcd9a8'],
  [10, '4f9de8', 'a9dcff'],
  [15, '4a95e0', 'b5e0ff'],
  [17.5, '6f7fd6', 'ffb37a'],
  [18.75, '5a3f8f', 'ff7a59'],
  [20, '1d2152', '4a2f6e'],
  [24, '0b1026', '1f2a5a'],
];
function skyAt(h: number) {
  const i = Math.max(0, SKY.findIndex(([k], j) => h >= k && h < (SKY[j + 1]?.[0] ?? 25)));
  const [h0, t0, b0] = SKY[i]!;
  const [h1, t1, b1] = SKY[Math.min(i + 1, SKY.length - 1)]!;
  const t = h1 === h0 ? 0 : (h - h0) / (h1 - h0);
  return { top: lerp(t0, t1, t), bottom: lerp(b0, b1, t) };
}

export function LiveSky({ tz, children, mode }: { tz: string; children: ReactNode; mode: DayMode }) {
  const reduce = useReducedMotion();
  const now = useNow();
  const w = toWallClock(now, tz);
  const h = w.hour + w.minute / 60;
  const { top, bottom } = skyAt(h);
  const isDay = h >= 6 && h < 18.75;
  // The sun travels 6:00 → 18:45, the moon 18:45 → 6:00, each along the same arc.
  const f = isDay ? (h - 6) / 12.75 : ((h < 6 ? h + 24 : h) - 18.75) / 11.25;
  const x = 40 + f * 56; // % across: the right part of the banner, clear of the greeting
  const y = 78 - Math.sin(f * Math.PI) * 58; // % down
  // On a phone the greeting fills the width, so the arc shrinks into the right-hand corner.
  const xs = 78 + f * 18;
  const ys = 62 - Math.sin(f * Math.PI) * 42;
  const night = !isDay;
  const ModeIcon = mode === 'morning' ? Sunrise : mode === 'evening' ? Moon : Sun;
  return (
    <div className="card relative overflow-hidden px-6 py-5 text-white" style={{ background: `linear-gradient(180deg, ${top}, ${bottom})`, minHeight: 132 }}>
      {/* stars at night */}
      {night &&
        [
          [8, 18],
          [16, 42],
          [27, 14],
          [39, 30],
          [52, 12],
          [63, 36],
          [72, 20],
          [84, 44],
          [91, 16],
        ].map(([sx, sy], i) => (
          <motion.span
            key={i}
            aria-hidden
            className="absolute h-1 w-1 rounded-full bg-white"
            style={{ left: `${sx}%`, top: `${sy}%` }}
            animate={reduce ? undefined : { opacity: [0.3, 1, 0.3] }}
            transition={{ duration: 2.5 + (i % 3), repeat: Infinity, delay: i * 0.3 }}
          />
        ))}
      {/* clouds by day */}
      {isDay &&
        [
          [10, 22, 60],
          [58, 14, 80],
        ].map(([cx, cy, cw], i) => (
          <motion.span
            key={i}
            aria-hidden
            className="absolute rounded-full bg-white/35 blur-[1px]"
            style={{ top: `${cy}%`, width: cw, height: cw! / 3 }}
            initial={{ left: `${cx}%` }}
            animate={reduce ? undefined : { left: [`${cx}%`, `${cx! + 6}%`, `${cx}%`] }}
            transition={{ duration: 40 + i * 15, repeat: Infinity, ease: 'easeInOut' }}
          />
        ))}
      {/* the arc and the sun or moon on it */}
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full sm:hidden">
        <path d="M78 62 Q87 -22 96 62" fill="none" stroke="white" strokeOpacity={0.25} strokeWidth={0.6} strokeDasharray="1.5 2" vectorEffect="non-scaling-stroke" />
      </svg>
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 hidden h-full w-full sm:block">
        <path d="M40 78 Q68 -38 96 78" fill="none" stroke="white" strokeOpacity={0.25} strokeWidth={0.6} strokeDasharray="1.5 2" vectorEffect="non-scaling-stroke" />
      </svg>
      <motion.span
        aria-hidden
        className="absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center overflow-hidden rounded-full [left:var(--xs)] [top:var(--ys)] sm:[left:var(--x)] sm:[top:var(--y)]"
        style={{
          ['--x' as string]: `${x}%`,
          ['--y' as string]: `${y}%`,
          ['--xs' as string]: `${xs}%`,
          ['--ys' as string]: `${ys}%`,
          width: night ? 30 : 38,
          height: night ? 30 : 38,
          background: night ? '#f4f1de' : h < 8 || h > 17 ? '#ffb347' : '#ffe066',
          boxShadow: night ? '0 0 18px 4px rgba(244,241,222,.35)' : '0 0 30px 10px rgba(255,214,102,.45)',
        }}
        animate={reduce ? undefined : { scale: [1, 1.04, 1] }}
        transition={{ duration: 4, repeat: Infinity }}
      >
        {night && <span className="absolute -right-1.5 -top-1.5 h-6 w-6 rounded-full" style={{ background: top }} />}
      </motion.span>
      {/* hills */}
      <svg aria-hidden viewBox="0 0 400 40" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 bottom-0 h-8 w-full">
        <path d="M0 40 L0 26 Q60 10 120 24 T240 22 T400 18 L400 40 Z" fill="black" opacity={night ? 0.35 : 0.12} />
      </svg>
      <div className="relative pr-16 [text-shadow:0_1px_3px_rgba(0,0,0,.3)] sm:pr-0">
        {children}
        <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-black/15 px-2 py-0.5 text-[11px] font-semibold">
          <ModeIcon className="h-3 w-3" /> {mode === 'morning' ? 'Morning view' : mode === 'evening' ? 'Evening view' : 'Day view'}
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- train
export interface Stop {
  key: string;
  at: Date;
  end?: Date;
  title: string;
}

const until = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} m` : ''}`;
};

export function TrainLine({ stops, tz }: { stops: Stop[]; tz: string }) {
  const reduce = useReducedMotion();
  const now = useNow(30_000).getTime();
  if (!stops.length) return null;
  // The line runs from an hour before the first stop to an hour after the last (always including now).
  const t0 = Math.min(stops[0]!.at.getTime() - 3600_000, now);
  const t1 = Math.max((stops.at(-1)!.end ?? stops.at(-1)!.at).getTime() + 3600_000, now);
  const pos = (t: number) => 4 + ((t - t0) / (t1 - t0)) * 92;
  const current = stops.find((s) => s.at.getTime() <= now && (s.end?.getTime() ?? s.at.getTime()) > now);
  const next = stops.find((s) => s.at.getTime() > now);
  const label = current ? `Now: ${current.title}${current.end ? ` · until ${fmtTime(current.end, tz)}` : ''}` : next ? `Next stop: ${next.title} in ${until(next.at.getTime() - now)}` : 'All stops done for today';
  return (
    <div className="mb-3">
      <p className="mb-2 text-sm font-semibold" aria-live="polite">
        {label}
      </p>
      <div className="relative h-16" role="img" aria-label={`Today's line: ${stops.length} stop${stops.length === 1 ? '' : 's'}. ${label}`}>
        {/* track: travelled part solid, the rest dashed */}
        <div className="absolute inset-x-0 top-6 h-1 rounded-full border-t-2 border-dashed border-border" />
        <div className="absolute left-0 top-6 h-1 rounded-full bg-primary/70" style={{ width: `${pos(now)}%` }} />
        {stops.map((s) => {
          const past = (s.end ?? s.at).getTime() < now;
          const on = s === current || s === next;
          return (
            <div key={s.key} className="absolute -translate-x-1/2 text-center" style={{ left: `${pos(s.at.getTime())}%`, top: 14 }}>
              <span className={cn('mx-auto block h-5 w-5 rounded-full border-4', past ? 'border-border bg-surface-2' : on ? 'border-primary bg-surface' : 'border-primary/60 bg-surface')} title={`${fmtTime(s.at, tz)} · ${s.title}`} />
              {(on || stops.length <= 5) && <span className={cn('mt-1 block max-w-24 truncate text-[10px] font-semibold', past && 'text-muted')}>{fmtTime(s.at, tz)}</span>}
            </div>
          );
        })}
        {/* the train at "now" */}
        <motion.span aria-hidden className="absolute -translate-x-1/2 text-xl leading-none" style={{ left: `${pos(now)}%`, top: -2 }} animate={reduce ? undefined : { y: [0, -1.5, 0] }} transition={{ duration: 0.8, repeat: Infinity }}>
          🚃
        </motion.span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- diyas
function Diya({ lit, name, emoji, onClick, planned, cue, stacked }: { lit: boolean; name: string; emoji: string; onClick: () => void; planned: boolean; cue: string | null; stacked: boolean }) {
  const reduce = useReducedMotion();
  return (
    <button onClick={onClick} aria-pressed={lit} aria-label={lit ? `Done: ${name}. Tap to undo` : `Light the diya: ${name}`} className={cn('relative flex w-24 shrink-0 cursor-pointer flex-col items-center gap-1 rounded-2xl p-1.5 transition hover:bg-surface-2', !planned && !lit && 'opacity-45')}>
      <svg viewBox="0 0 60 56" className="h-14 w-16" aria-hidden>
        {lit && <circle cx={30} cy={20} r={18} fill="#ffcf6b" opacity={0.28} />}
        <AnimatePresence>
          {lit && (
            <motion.g initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0, opacity: 0 }} style={{ originX: 0.5, originY: 1 }}>
              <motion.path
                d="M30 6 C23 16 25 26 30 27 C35 26 37 16 30 6 Z"
                fill="#F59E0B"
                animate={reduce ? undefined : { scaleY: [1, 1.12, 0.94, 1.06, 1], skewX: [0, 4, -3, 2, 0] }}
                transition={{ duration: 1.6, repeat: Infinity }}
                style={{ originX: 0.5, originY: 1 }}
              />
              <path d="M30 13 C27 19 28 25 30 25.5 C32 25 33 19 30 13 Z" fill="#fff3b0" />
            </motion.g>
          )}
        </AnimatePresence>
        <rect x={29} y={26} width={2} height={5} rx={1} fill="#5b3a1e" />
        {/* the clay lamp */}
        <path d="M6 32 Q30 30 54 32 Q50 48 30 50 Q10 48 6 32 Z" fill={lit ? '#d9774a' : '#b58e75'} />
        <path d="M6 32 Q30 36 54 32" fill="none" stroke="#7a3d1e" strokeWidth={1.5} />
        <path d="M48 31 Q57 27 58 31 Q55 34 50 33" fill={lit ? '#d9774a' : '#b58e75'} />
        <circle cx={18} cy={41} r={1.5} fill="#ffd166" opacity={lit ? 0.9 : 0.4} />
        <circle cx={30} cy={44} r={1.5} fill="#ffd166" opacity={lit ? 0.9 : 0.4} />
        <circle cx={42} cy={41} r={1.5} fill="#ffd166" opacity={lit ? 0.9 : 0.4} />
      </svg>
      <span className="line-clamp-2 w-full text-center text-[11px] font-semibold leading-tight">
        <span aria-hidden>{emoji} </span>
        {name}
      </span>
      {(cue || stacked) && <span className="w-full text-center text-[10px] leading-tight text-muted">{stacked ? <b className="text-text">Smoothly stacked.</b> : cue}</span>}
      {stacked && !reduce && (
        <motion.span
          className="pointer-events-none absolute -right-1 -top-2"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: [0, 1, 1, 0], y: [10, -4, -4, -8], scaleX: [1, 1.2, 0.88, 1.15, 1] }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
        >
          <VunePose size={44} />
        </motion.span>
      )}
    </button>
  );
}

/** The current part of the day comes first; habits without a moment come last. */
const PERIOD_ORDER: Record<DayMode, DayMode[]> = { morning: ['morning', 'day', 'evening'], day: ['day', 'evening', 'morning'], evening: ['evening', 'morning', 'day'] };

export function DiyaRow({ date, mode }: { date: string; mode: DayMode }) {
  const invalidate = useInvalidate();
  const tz = useTimeZone();
  const choices = useChoices();
  const [stacked, setStacked] = useState<string | null>(null);
  const [tip, setTip] = useState<string | null>(null);
  const [shrink, setShrink] = useState<Shrinkable | null>(null);
  const from = addDays(date, -RHYTHM_DAYS);
  const habits = useQuery({ queryKey: [...qk.habits(from, date), 'active'], queryFn: () => api.get<Habit[]>(`/habits${qs({ from, to: date, archived: 'false' })}`) });
  const toggle = useMutation({
    mutationFn: (v: { id: string; done: boolean }) => api.post(`/habits/${v.id}/logs`, { date, done: v.done }),
    onSuccess: () => invalidate(['habits'], ['diary']),
    onError: (e) => toast.error((e as Error).message),
  });
  if (habits.isLoading)
    return (
      <div aria-hidden className="flex gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="grid justify-items-center gap-2">
            <Skeleton className="h-14 w-14 rounded-full" />
            <Skeleton className="h-3 w-12 rounded-full" />
          </div>
        ))}
      </div>
    );
  const list = habits.data ?? [];
  if (!list.length)
    return (
      <p className="text-sm text-muted">
        No habits yet. <Link to="/track" className="font-semibold text-primary hover:underline">Add one in Track</Link> and it becomes a diya here.
      </p>
    );
  // Today's planned habits first; the rest rest unlit (you can still light them).
  const sorted = [...list].sort((a, b) => Number(isScheduledOn(b, date)) - Number(isScheduledOn(a, date)));
  const lit = list.filter((h) => h.doneDates.includes(date)).length;

  const light = (h: Habit) => {
    const done = !h.doneDates.includes(date);
    setTip(null);
    toggle.mutate(
      { id: h.id, done },
      {
        onSuccess: () => {
          if (!done) return;
          celebrateVune('Lit!');
          if (rhythmOf(h, date, tz).state === 'missed_yesterday_only') {
            play('chime');
            celebrate('bounced', 'Missed yesterday? Handled today.');
          } else if (cueLabel(h)) {
            setStacked(h.id);
            window.setTimeout(() => setStacked((s) => (s === h.id ? null : s)), 2200);
          }
        },
      },
    );
  };
  /** Which habits get a full-width row with a kind word: one missed day, or a couple. */
  const nudge = (h: Habit) => {
    if (h.doneDates.includes(date) || !isScheduledOn(h, date)) return null;
    const { state } = rhythmOf(h, date, tz);
    if (state === 'missed_two_plus') return h.isShrunk || choices.kept[h.id] === date ? null : state;
    return state === 'ok' ? null : state;
  };
  const tile = (h: Habit) => (
    <Diya key={h.id} name={h.name} emoji={h.icon || '✨'} lit={h.doneDates.includes(date)} planned={isScheduledOn(h, date)} cue={cueLabel(h)} stacked={stacked === h.id} onClick={() => light(h)} />
  );
  const blocks = [
    ...PERIOD_ORDER[mode].map((p) => ({ key: p as string, title: `${DAY_PERIOD_LABEL[p]}${p === mode ? ' · now' : ''}`, habits: sorted.filter((h) => h.dayPeriod === p) })),
    { key: 'any', title: 'Any time', habits: sorted.filter((h) => !h.dayPeriod) },
  ].filter((b) => b.habits.length);

  return (
    <div>
      <p className="mb-1 text-xs text-muted" aria-live="polite">
        {lit === 0 ? 'Light a diya for each habit you do today.' : `${lit} diya${lit === 1 ? '' : 's'} lit today`}
      </p>
      <div className="divide-y divide-border">
        {blocks.map((b) => (
          <section key={b.key} aria-label={b.title} className="py-2.5 last:pb-0">
            <h3 className="mb-1 text-xs font-bold text-primary">{b.title}</h3>
            {b.habits.filter(nudge).map((h) => (
              <div key={h.id} className="relative mb-1 flex items-center gap-2 overflow-hidden rounded-2xl bg-surface-2/60 pr-2">
                {tile(h)}
                {nudge(h) === 'missed_yesterday_only' ? (
                  <>
                    <div className="min-w-0 flex-1 py-2 pr-14">
                      <button
                        type="button"
                        onClick={() => {
                          // The very first tap explains; every later one lights the diya.
                          if (choices.tipSeen) return light(h);
                          markTipSeen();
                          setTip(h.id);
                        }}
                        className="min-h-10 cursor-pointer rounded-full bg-[#FEF3C7] px-4 text-sm font-semibold text-[#1E293B] hover:bg-[#FDE68A]"
                      >
                        Bounce back
                      </button>
                      {tip === h.id && (
                        <p role="status" className="mt-2 text-xs">
                          Missing once is life. Showing up today keeps the rhythm alive. · Never Miss Twice
                        </p>
                      )}
                    </div>
                    <span className="pointer-events-none absolute -bottom-7 -right-3">
                      <VunePose size={82} />
                    </span>
                  </>
                ) : (
                  <div className="min-w-0 flex-1 py-2.5 text-sm">
                    Been a full couple of days? Shrink this to 2 mins until it feels easy again.
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Button size="sm" onClick={() => setShrink(shrinkableHabit(h))}>
                        Shrink it
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => keepAsIs(h.id, date)}>
                        Keep as is
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
            <div className="flex flex-wrap gap-1">{b.habits.filter((h) => !nudge(h)).map(tile)}</div>
          </section>
        ))}
      </div>
      {shrink && <ShrinkSheet item={shrink} onClose={() => setShrink(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- evening
export function EveningCard({ date }: { date: string }) {
  const invalidate = useInvalidate();
  const [line, setLine] = useState('');
  const day = useQuery({ queryKey: qk.diary(date), queryFn: () => api.get<DiaryDay>(`/diary/day/${date}`) });
  const setMood = useMutation({
    mutationFn: (m: number) => api.put('/health/mood/day', { date, mood: m }),
    onSuccess: () => invalidate(['mood'], qk.diary(date)),
    onError: (e) => toast.error((e as Error).message),
  });
  const close = useMutation({
    mutationFn: () => api.post('/diary/entries', { entryDate: date, kind: 'journal', content: line.trim() }),
    onSuccess: () => {
      invalidate(qk.diary(date));
      setLine('');
      toast.success('Day closed ✨ It’s in your journal.');
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const s = day.data?.stats;
  const closed = (day.data?.entries ?? []).some((e) => e.kind === 'journal');
  const done = useMemo(() => {
    if (!s) return '';
    const parts = [
      s.tasksCompleted ? `${s.tasksCompleted} task${s.tasksCompleted === 1 ? '' : 's'} done` : null,
      s.habitsDone ? `${s.habitsDone} diya${s.habitsDone === 1 ? '' : 's'} lit` : null,
      s.activeMinutes ? `${s.activeMinutes} min moving` : null,
      s.photos ? `${s.photos} photo${s.photos === 1 ? '' : 's'}` : null,
    ].filter(Boolean);
    return parts.length ? parts.join(' · ') : 'A quiet day — that counts too.';
  }, [s]);

  return (
    <Card className="relative overflow-hidden" style={{ background: 'linear-gradient(160deg, color-mix(in srgb, #6a5acd 20%, var(--surface)), var(--surface))' }}>
      <CardHeader title="How was today?" icon={<Moon className="h-4 w-4" />} subtitle={day.isLoading ? undefined : done} />
      <div className="flex gap-1.5" role="radiogroup" aria-label="How are you feeling?">
        {MOODS.map((m) => (
          <button
            key={m.value}
            role="radio"
            aria-checked={s?.mood === m.value}
            onClick={() => setMood.mutate(m.value)}
            className={cn('flex flex-1 cursor-pointer flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition', s?.mood === m.value ? 'bg-primary-soft ring-2 ring-primary' : 'hover:bg-surface-2')}
          >
            <span className={cn('text-xl transition', s?.mood != null && s.mood !== m.value && 'opacity-50 grayscale')} aria-hidden>
              {m.emoji}
            </span>
            {m.label}
          </button>
        ))}
      </div>
      {s?.mood != null && <MoodFriend mood={s.mood} compact />}
      {closed ? (
        <p className="mt-3 flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-sm">
          <BookHeart className="h-4 w-4 text-primary" /> Today’s closed.{' '}
          <Link to="/journal" className="font-semibold text-primary hover:underline">
            See it in your journal
          </Link>
        </p>
      ) : (
        <form
          className="mt-3 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (line.trim()) close.mutate();
          }}
        >
          <Input value={line} onChange={(e) => setLine(e.target.value)} maxLength={500} placeholder="One line about today…" aria-label="One line about today" />
          <Button type="submit" loading={close.isPending} disabled={!line.trim()}>
            <BookHeart className="h-4 w-4" /> Close the day
          </Button>
        </form>
      )}
    </Card>
  );
}
