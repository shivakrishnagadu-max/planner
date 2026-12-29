/**
 * Track ritual cards: tactile, one-glance trackers for the basics.
 *   Water     — a fish bowl that fills with every glass; the fish livens up as it rises.
 *   Breathe   — box breathing: a dot traces in 4 · hold 4 · out 4 · hold 4; minutes count as meditation.
 *   Sleep     — a 24-hour clock: drag the moon (bedtime) and sun (wake-up); dots are the week's bedtimes.
 *   Meals     — tap the plate when you eat; within 45 min of your usual time is "on time".
 *   Move      — walk or work out and watch the walker reach the flag.
 * Every number comes from your own logs (GET /rituals).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Minus, Plus, Settings2, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import type { MealId, RitualsDay } from '@lp/shared';
import { api } from '@/lib/api';
import { DERIVED, useUpdatePreferences } from '@/hooks/useMe';
import { fmtDate, useTimeZone, useToday } from '@/lib/dates';
import { cn } from '@/lib/cn';

export const ritualsKey = (date: string) => ['rituals', date] as const;

export function useRituals(date: string) {
  return useQuery({ queryKey: ritualsKey(date), queryFn: () => api.get<RitualsDay>(`/rituals?date=${date}`) });
}

/** Writes return the whole day, so the cache is updated in place (no flicker). */
function useRitualWrite(date: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ method, path, body }: { method: 'post' | 'put'; path: string; body: unknown }) => (method === 'post' ? api.post<RitualsDay>(path, body) : api.put<RitualsDay>(path, body)),
    onSuccess: (day) => {
      qc.setQueryData(ritualsKey(date), day);
      for (const k of DERIVED) qc.invalidateQueries({ queryKey: k as unknown as unknown[] });
      qc.invalidateQueries({ queryKey: ['water'] });
    },
    onError: (e) => toast.error((e as Error).message),
  });
}

const soft = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, var(--surface))`;

function RitualCard({ title, text, children, bg, className, footnote }: { title: string; text: ReactNode; children: ReactNode; bg: string; className?: string; footnote?: ReactNode }) {
  return (
    <article className={cn('flex flex-col', className)}>
      <div className="relative h-72 overflow-hidden rounded-3xl border border-border shadow-sm" style={{ background: bg }}>
        {children}
      </div>
      <h3 className="mt-3 font-display text-xl font-bold">{title}</h3>
      <div className="mt-0.5 text-sm text-muted">{text}</div>
      {footnote && <div className="mt-1 text-[11px] text-muted">{footnote}</div>}
    </article>
  );
}

// ---------------------------------------------------------------- water: fish bowl
const GLASS_SIZES = [150, 200, 250, 300, 350, 500];
const litres = (ml: number) => `${+(ml / 1000).toFixed(2)} L`;

/** Pick your glass: the goal is then counted in glasses of that size. */
function GlassSize({ glassMl }: { glassMl: number }) {
  const [open, setOpen] = useState(false);
  const prefs = useUpdatePreferences();
  const qc = useQueryClient();
  return (
    <div className="absolute right-3 top-3 z-10 text-right">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="cursor-pointer rounded-full bg-white/70 px-2.5 py-1 text-[11px] font-semibold text-[#1f6f93] shadow-sm hover:bg-white">
        🥛 {glassMl} ml glass ▾
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="mt-1 w-44 rounded-2xl border border-border bg-surface p-2 text-left shadow-lg"
            role="radiogroup"
            aria-label="Glass size"
          >
            <p className="px-1 pb-1 text-[11px] text-muted">How big is your glass?</p>
            <div className="grid grid-cols-3 gap-1">
              {GLASS_SIZES.map((ml) => (
                <button
                  key={ml}
                  role="radio"
                  aria-checked={ml === glassMl}
                  onClick={() =>
                    prefs.mutate(
                      { glassMl: ml },
                      {
                        onSuccess: () => {
                          setOpen(false);
                          void qc.invalidateQueries({ queryKey: ['rituals'] });
                          void qc.invalidateQueries({ queryKey: ['body'] });
                        },
                        onError: (e) => toast.error((e as Error).message),
                      },
                    )
                  }
                  className={cn('cursor-pointer rounded-lg border px-1 py-1 text-xs font-semibold', ml === glassMl ? 'border-primary bg-primary-soft' : 'border-border hover:bg-surface-2')}
                >
                  {ml}
                </button>
              ))}
            </div>
            <p className="px-1 pt-1 text-[10px] text-muted">A tea cup is about 150 ml, a tumbler 250–300 ml, a bottle 500 ml.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function WaterCard({ date, day }: { date: string; day: RitualsDay }) {
  const write = useRitualWrite(date);
  const { glasses, goalGlasses, glassMl, totalMl, goalMl, goalAuto } = day.water;
  const f = Math.min(1, glasses / goalGlasses);
  // A puddle is always left so the fish is never stranded; it rises to the rim at your goal.
  const level = 0.14 + 0.78 * f;
  const surface = 188 - (188 - 46) * level;
  // The fish swims in the middle of the water; with only the puddle left it lies low.
  const fishY = glasses === 0 ? 178 : Math.min(170, (surface + 16 + 176) / 2);
  const speed = 9 - 5.5 * f; // seconds per lap: lazy when low, zippy when full
  const reached = f >= 1;
  return (
    <RitualCard
      title="Keep the bowl full"
      text={
        glasses === 0 ? (
          'Your fish is thirsty too. Pour a glass when you have one.'
        ) : reached ? (
          <span className="font-semibold text-text">Bowl full — goal reached. Your fish is delighted 🎉</span>
        ) : (
          `Each glass you drink tops up the bowl. ${goalGlasses - glasses} more to the rim.`
        )
      }
      footnote={
        <>
          Goal {litres(goalMl)} = {goalGlasses} glasses of {glassMl} ml · {goalAuto ? 'about 35 ml per kg of your weight' : 'your own goal'}
        </>
      }
      bg={`linear-gradient(170deg, ${soft('#5fd0e8', 34)}, ${soft('#d7f6ff', 22)})`}
    >
      <div className="absolute left-5 top-4">
        <p className="font-display text-3xl font-bold text-text">
          {glasses}
          <span className="text-base font-semibold text-muted"> of {goalGlasses}</span>
        </p>
        <p className="text-[11px] font-semibold text-muted">
          {litres(totalMl)} of {litres(goalMl)}
        </p>
      </div>
      <GlassSize glassMl={glassMl} />
      <svg viewBox="0 0 200 200" className="absolute left-1/2 top-11 h-44 -translate-x-1/2" role="img" aria-label={`Fish bowl: ${glasses} of ${goalGlasses} glasses`}>
        <defs>
          <clipPath id="bowl-clip">
            <circle cx="100" cy="116" r="74" />
          </clipPath>
          <linearGradient id="bowl-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7fdcf0" />
            <stop offset="100%" stopColor="#2a9fd0" />
          </linearGradient>
        </defs>
        <g clipPath="url(#bowl-clip)">
          <motion.rect x="0" width="200" height="220" fill="url(#bowl-water)" opacity="0.85" initial={false} animate={{ y: surface }} transition={{ type: 'spring', damping: 18, stiffness: 80 }} />
          <motion.path
            d="M-40 0 Q-25 -5 -10 0 T20 0 T50 0 T80 0 T110 0 T140 0 T170 0 T200 0 T230 0 V10 H-40 Z"
            fill="#a8ecfb"
            initial={false}
            animate={{ y: surface - 2, x: [0, -30] }}
            transition={{ y: { type: 'spring', damping: 18, stiffness: 80 }, x: { duration: 2.6, repeat: Infinity, ease: 'linear' } }}
          />
          {/* pebbles and a swaying weed */}
          {[
            [70, 186, '#f6c177'],
            [88, 190, '#c4a7e7'],
            [110, 188, '#ebbcba'],
            [128, 190, '#9ccfd8'],
          ].map(([x, y, c], i) => (
            <ellipse key={i} cx={x as number} cy={y as number} rx="9" ry="5" fill={c as string} />
          ))}
          <motion.path d="M150 192 q-8 -18 0 -34 q8 -16 0 -30" stroke="#3fae6a" strokeWidth="5" strokeLinecap="round" fill="none" style={{ transformOrigin: '150px 192px' }} animate={{ rotate: [-6, 6, -6] }} transition={{ duration: 4, repeat: Infinity }} />
          {/* the fish: swims back and forth, turning at each end */}
          <motion.g
            initial={false}
            animate={{ x: [56, 138, 138, 56, 56], y: [fishY, fishY - 6, fishY, fishY + 4, fishY] }}
            transition={{ duration: speed, repeat: Infinity, ease: 'easeInOut', times: [0, 0.46, 0.5, 0.96, 1] }}
          >
            <motion.g animate={{ scaleX: [1, 1, -1, -1, 1] }} transition={{ duration: speed, repeat: Infinity, times: [0, 0.46, 0.5, 0.96, 1] }}>
              <path d="M-14 0 L-24 -9 L-24 9 Z" fill="#ff8a3d" />
              <ellipse cx="0" cy="0" rx="16" ry="10" fill="#ff9f4a" />
              <path d="M-2 -9 q6 -7 10 0" fill="#ff8a3d" />
              <circle cx="8" cy="-2" r="3" fill="white" />
              <circle cx="9" cy="-2" r="1.6" fill="#1f2937" />
              <path d="M12 4 q2 1 3 0" stroke="#1f2937" strokeWidth="1" fill="none" strokeLinecap="round" />
            </motion.g>
          </motion.g>
          {/* bubbles: a trickle normally, a fountain at the goal */}
          {Array.from({ length: reached ? 7 : glasses > 0 ? 3 : 0 }, (_, i) => (
            <motion.circle
              key={i}
              cx={70 + ((i * 23) % 70)}
              r={2 + (i % 3)}
              fill="none"
              stroke="white"
              strokeOpacity="0.8"
              initial={{ cy: 180, opacity: 0 }}
              animate={{ cy: [180, surface + 4], opacity: [0, 0.9, 0] }}
              transition={{ duration: 2.4 + (i % 3) * 0.6, repeat: Infinity, delay: i * 0.5 }}
            />
          ))}
        </g>
        {/* the glass bowl */}
        <path d="M66 50 A74 74 0 1 0 134 50" fill="none" stroke="var(--text-muted)" strokeOpacity="0.55" strokeWidth="3" />
        <ellipse cx="100" cy="50" rx="34" ry="5" fill="none" stroke="var(--text-muted)" strokeOpacity="0.55" strokeWidth="3" />
        <path d="M48 96 q-6 30 10 58" stroke="white" strokeOpacity="0.5" strokeWidth="4" strokeLinecap="round" fill="none" />
      </svg>
      <div className="absolute inset-x-4 bottom-4 flex gap-2">
        <button
          onClick={() => write.mutate({ method: 'post', path: '/rituals/water', body: { date, delta: 1 } })}
          disabled={write.isPending}
          className="flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#1f8fbf] text-sm font-semibold text-white shadow hover:brightness-110 disabled:opacity-70"
        >
          <Plus className="h-4 w-4" /> Pour a glass <span className="font-normal opacity-80">· {glassMl} ml</span>
        </button>
        {glasses > 0 && (
          <button
            onClick={() => write.mutate({ method: 'post', path: '/rituals/water', body: { date, delta: -1 } })}
            aria-label="Take a glass back"
            className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl bg-white/70 text-[#1f8fbf] hover:bg-white"
          >
            <Minus className="h-4 w-4" />
          </button>
        )}
      </div>
    </RitualCard>
  );
}

// ---------------------------------------------------------------- breathe: box breathing
const SIDE = 4; // seconds per side: in 4 · hold 4 · out 4 · hold 4
const PHASES = [
  { word: 'Breathe in', short: 'in' },
  { word: 'Hold', short: 'hold' },
  { word: 'Breathe out', short: 'out' },
  { word: 'Hold', short: 'hold' },
];

export function BreatheCard({ date, day }: { date: string; day: RitualsDay }) {
  const write = useRitualWrite(date);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const started = useRef(0);
  useEffect(() => {
    if (!running) return;
    started.current = Date.now() - elapsed * 1000;
    const t = setInterval(() => setElapsed((Date.now() - started.current) / 1000), 50);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  const lapLen = SIDE * 4;
  const inLap = elapsed % lapLen;
  const side = Math.floor(inLap / SIDE);
  const along = (inLap % SIDE) / SIDE;
  const count = SIDE - Math.floor(inLap % SIDE);
  const lap = Math.floor(elapsed / lapLen) + 1;
  // Square 44..156: top edge L→R (in), right T→B (hold), bottom R→L (out), left B→T (hold).
  const [a, b] = [44, 156];
  const pos = running
    ? side === 0
      ? { x: a + (b - a) * along, y: a }
      : side === 1
        ? { x: b, y: a + (b - a) * along }
        : side === 2
          ? { x: b - (b - a) * along, y: b }
          : { x: a, y: b - (b - a) * along }
    : { x: a, y: a };
  const corners = [
    { x: b, y: a },
    { x: b, y: b },
    { x: a, y: b },
    { x: a, y: a },
  ];
  // Inner square breathes: grows on "in", stays on "hold", shrinks on "out".
  const inner = !running ? 0.55 : side === 0 ? 0.55 + 0.4 * along : side === 1 ? 0.95 : side === 2 ? 0.95 - 0.4 * along : 0.55;

  const finish = () => {
    setRunning(false);
    const minutes = elapsed >= 45 ? Math.max(1, Math.round(elapsed / 60)) : 0;
    setElapsed(0);
    if (minutes) {
      write.mutate({ method: 'post', path: '/rituals/minutes', body: { date, kind: 'meditation', minutes } });
      toast.success(`${minutes} minute${minutes === 1 ? '' : 's'} of box breathing — nicely done`);
    } else toast('Stay for about a minute (four laps) to count it');
  };

  return (
    <RitualCard
      title="Box breathing"
      text={
        <>
          In for 4, hold for 4, out for 4, hold for 4 — follow the dot round the square. Four laps is a minute; it counts as meditation.
          {day.meditation.minutes > 0 && <span className="font-semibold text-text"> Today: {day.meditation.minutes} min.</span>}
        </>
      }
      bg={`linear-gradient(170deg, ${soft('#9b8cff', 34)}, ${soft('#7fd6c6', 28)})`}
    >
      <svg viewBox="0 0 200 200" className="absolute left-1/2 top-4 h-60 -translate-x-1/2" aria-hidden>
        <rect x={a} y={a} width={b - a} height={b - a} rx="10" fill="none" stroke="var(--text)" strokeOpacity="0.18" strokeWidth="6" />
        <rect
          x={100 - ((b - a) / 2) * inner}
          y={100 - ((b - a) / 2) * inner}
          width={(b - a) * inner}
          height={(b - a) * inner}
          rx="14"
          fill="white"
          opacity={running ? 0.28 : 0.16}
          style={{ transition: 'all 120ms linear' }}
        />
        {running && (
          <rect
            x={a}
            y={a}
            width={b - a}
            height={b - a}
            rx="10"
            fill="none"
            stroke="#6d5dfc"
            strokeWidth="6"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray={`${inLap / lapLen} 1`}
            // rect paths start at the top-left corner going right, matching the dot
          />
        )}
        {corners.map((c, i) => (
          // A corner lights up once the dot has passed it this lap (the start corner is lit while running).
          <circle key={i} cx={c.x} cy={c.y} r="6" fill={running && (side > i || i === 3) ? '#6d5dfc' : 'var(--surface)'} stroke="#6d5dfc" strokeWidth="2" opacity={running ? 1 : 0.5} />
        ))}
        <text x="100" y="34" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text)" opacity={running && side === 0 ? 1 : 0.5}>
          in 4
        </text>
        <text x="172" y="103" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text)" opacity={running && side === 1 ? 1 : 0.5}>
          hold
        </text>
        <text x="100" y="174" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text)" opacity={running && side === 2 ? 1 : 0.5}>
          out 4
        </text>
        <text x="28" y="103" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text)" opacity={running && side === 3 ? 1 : 0.5}>
          hold
        </text>
        <circle cx={pos.x} cy={pos.y} r="9" fill="#6d5dfc" stroke="white" strokeWidth="3" />
      </svg>
      <button
        onClick={() => (running ? finish() : setRunning(true))}
        aria-label={running ? 'Finish box breathing' : 'Begin box breathing'}
        className="absolute left-1/2 top-[7.5rem] grid h-24 w-24 -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center rounded-2xl text-center"
      >
        {running ? (
          <span>
            <span className="block text-xs font-bold uppercase tracking-wide text-muted">{PHASES[side]!.word}</span>
            <span className="block font-display text-4xl font-bold leading-none">{count}</span>
            <span className="mt-1 block text-[11px] font-semibold text-muted">lap {lap} · tap to finish</span>
          </span>
        ) : (
          <span className="font-display text-lg font-bold">Begin</span>
        )}
      </button>
    </RitualCard>
  );
}

// ---------------------------------------------------------------- sleep: 24-hour clock
const DAY_MIN = 1440;
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHHmm = (m: number) => {
  const v = ((Math.round(m) % DAY_MIN) + DAY_MIN) % DAY_MIN;
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
};
const span = (bed: string, wake: string) => (toMin(wake) - toMin(bed) + DAY_MIN) % DAY_MIN || DAY_MIN;
const fmtClock = (hhmm: string) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(`2000-01-01T${hhmm}:00Z`));
const fmtDur = (min: number) => `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}`;

export function SleepCard({ date, day }: { date: string; day: RitualsDay }) {
  const write = useRitualWrite(date);
  const saved = day.sleep.bed && day.sleep.wake ? { bed: day.sleep.bed, wake: day.sleep.wake } : null;
  const [win, setWinState] = useState(saved ?? { bed: '23:00', wake: '07:00' });
  // The latest position, so releasing the drag saves where the handle actually ended up.
  const latest = useRef(win);
  const setWin = (next: { bed: string; wake: string } | ((w: { bed: string; wake: string }) => { bed: string; wake: string })) => {
    const v = typeof next === 'function' ? next(latest.current) : next;
    latest.current = v;
    setWinState(v);
  };
  const [active, setActive] = useState<'bed' | 'wake'>('wake');
  const drag = useRef<'bed' | 'wake' | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!drag.current) setWin(saved ?? { bed: '23:00', wake: '07:00' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved?.bed, saved?.wake]);

  // Midnight at the top, noon at the bottom, clockwise.
  const cx = 110;
  const cy = 110;
  const r = 78;
  const pt = (m: number, rr = r) => {
    const t = (m / DAY_MIN) * Math.PI * 2;
    return { x: cx + rr * Math.sin(t), y: cy - rr * Math.cos(t) };
  };
  const minuteAt = (clientX: number, clientY: number) => {
    const box = svg.current!.getBoundingClientRect();
    const x = ((clientX - box.left) / box.width) * 220 - cx;
    const y = ((clientY - box.top) / box.height) * 220 - cy;
    let t = Math.atan2(x, -y);
    if (t < 0) t += Math.PI * 2;
    return Math.round(((t / (Math.PI * 2)) * DAY_MIN) / 15) * 15;
  };
  const save = (w: { bed: string; wake: string } | null) => write.mutate({ method: 'put', path: '/rituals/sleep-window', body: { date, bed: w?.bed ?? null, wake: w?.wake ?? null } });

  const bedM = toMin(win.bed);
  const wakeM = toMin(win.wake);
  const dur = span(win.bed, win.wake);
  const p0 = pt(bedM);
  const p1 = pt(wakeM);
  const arc = `M ${p0.x} ${p0.y} A ${r} ${r} 0 ${dur > DAY_MIN / 2 ? 1 : 0} 1 ${p1.x} ${p1.y}`;
  const weekBeds = day.sleep.week.filter((w) => w.bed && w.date !== date).map((w) => w.bed!);
  const bedSpread = (() => {
    if (weekBeds.length < 3) return null;
    // Spread of bedtimes around midnight (shift evening times to negative minutes).
    const vals = weekBeds.map((b) => (toMin(b) > 720 ? toMin(b) - DAY_MIN : toMin(b)));
    return Math.max(...vals) - Math.min(...vals);
  })();

  return (
    <RitualCard
      title="Your sleep clock"
      text={
        saved ? (
          <>
            {fmtClock(win.bed)} → {fmtClock(win.wake)} · <span className="font-semibold text-text">{fmtDur(dur)}</span>
            {bedSpread !== null && <> · bedtimes this week vary by {bedSpread <= 60 ? 'under an hour — nice and regular' : fmtDur(bedSpread)}</>}
          </>
        ) : (
          'Drag the moon to when you fell asleep and the sun to when you woke. The dots are this week’s bedtimes.'
        )
      }
      bg="linear-gradient(170deg, #1b2148, #2c2f6b 55%, #3d3a7a)"
    >
      <svg
        ref={svg}
        viewBox="0 0 220 220"
        className="absolute left-1/2 top-3 h-64 -translate-x-1/2 touch-none select-none"
        onPointerDown={(e) => {
          const m = minuteAt(e.clientX, e.clientY);
          const dist = (x: number) => Math.min(Math.abs(x - m), DAY_MIN - Math.abs(x - m));
          const which = dist(bedM) <= dist(wakeM) ? 'bed' : 'wake';
          drag.current = which;
          setActive(which);
          (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
          setWin((w) => ({ ...w, [which]: toHHmm(m) }));
        }}
        onPointerMove={(e) => {
          const which = drag.current;
          if (which) setWin((w) => ({ ...w, [which]: toHHmm(minuteAt(e.clientX, e.clientY)) }));
        }}
        onPointerUp={() => {
          if (!drag.current) return;
          drag.current = null;
          save(latest.current);
        }}
        tabIndex={0}
        role="group"
        aria-label={`Sleep clock: bedtime ${fmtClock(win.bed)}, wake-up ${fmtClock(win.wake)}. Arrow keys move the ${active === 'bed' ? 'moon' : 'sun'}; Tab-style toggle with B and W.`}
        onKeyDown={(e) => {
          if (e.key === 'b' || e.key === 'B') return setActive('bed');
          if (e.key === 'w' || e.key === 'W') return setActive('wake');
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          const next = { ...win, [active]: toHHmm(toMin(win[active]) + (e.key === 'ArrowRight' ? 15 : -15)) };
          setWin(next);
          save(next);
        }}
      >
        {/* dial */}
        <circle cx={cx} cy={cy} r={r} fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.14)" strokeWidth="16" />
        {Array.from({ length: 24 }, (_, h) => {
          const o = pt(h * 60, r + 14);
          const i = pt(h * 60, r + (h % 6 === 0 ? 8 : 11));
          return <line key={h} x1={i.x} y1={i.y} x2={o.x} y2={o.y} stroke="rgba(255,255,255,0.4)" strokeWidth={h % 6 === 0 ? 2 : 1} />;
        })}
        {[
          [0, '12a'],
          [360, '6a'],
          [720, '12p'],
          [1080, '6p'],
        ].map(([m, label]) => {
          const p = pt(m as number, r - 22);
          return (
            <text key={label} x={p.x} y={p.y + 3} textAnchor="middle" fontSize="9" fill="rgba(255,255,255,0.55)">
              {label}
            </text>
          );
        })}
        {/* this week's bedtimes */}
        {weekBeds.map((b, i) => {
          const p = pt(toMin(b), r);
          return <circle key={i} cx={p.x} cy={p.y} r="2.5" fill="#c4b5fd" opacity="0.7" />;
        })}
        {/* the night */}
        <defs>
          <linearGradient id="sleep-arc" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#a78bfa" />
            <stop offset="100%" stopColor="#fbbf24" />
          </linearGradient>
        </defs>
        <path d={arc} fill="none" stroke="url(#sleep-arc)" strokeWidth="16" strokeLinecap="round" opacity={saved ? 1 : 0.45} />
        {/* handles */}
        <g style={{ cursor: 'grab' }}>
          <circle cx={p0.x} cy={p0.y} r="14" fill="#312e81" stroke={active === 'bed' ? 'white' : 'rgba(255,255,255,0.4)'} strokeWidth="2" />
          <text x={p0.x} y={p0.y + 5} textAnchor="middle" fontSize="14">
            🌙
          </text>
          <circle cx={p1.x} cy={p1.y} r="14" fill="#78350f" stroke={active === 'wake' ? 'white' : 'rgba(255,255,255,0.4)'} strokeWidth="2" />
          <text x={p1.x} y={p1.y + 5} textAnchor="middle" fontSize="14">
            ☀️
          </text>
        </g>
        {/* centre */}
        <text x={cx} y={cy - 4} textAnchor="middle" fontSize="24" fontWeight="700" fill="white">
          {fmtDur(dur)}
        </text>
        <text x={cx} y={cy + 14} textAnchor="middle" fontSize="9" fill="rgba(255,255,255,0.7)">
          {saved ? `${fmtClock(win.bed)} → ${fmtClock(win.wake)}` : 'drag 🌙 and ☀️'}
        </text>
      </svg>
      {saved && (
        <button onClick={() => save(null)} className="absolute bottom-3 right-4 cursor-pointer text-xs font-semibold text-white/60 hover:text-white">
          Clear
        </button>
      )}
    </RitualCard>
  );
}

// ---------------------------------------------------------------- meals
const MEAL_META: Record<MealId, { label: string; food: string }> = {
  breakfast: { label: 'Breakfast', food: '🍳' },
  lunch: { label: 'Lunch', food: '🍛' },
  dinner: { label: 'Dinner', food: '🍲' },
};
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const fmtGap = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? ` ${Math.round(min % 60)}m` : ''}` : `${Math.round(min)}m`);
const fmtHm = (hhmm: string) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(`2000-01-01T${hhmm}:00Z`));

export function MealsCard({ date, day }: { date: string; day: RitualsDay }) {
  const write = useRitualWrite(date);
  const tz = useTimeZone();
  const today = useToday();
  const [editing, setEditing] = useState(false);
  const now = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
  // Sun arc across the day, 06:00 → 23:00.
  const pos = (hhmm: string) => {
    const f = Math.min(1, Math.max(0, (minutesOf(hhmm) - 360) / (1380 - 360)));
    const a = Math.PI - f * Math.PI;
    return { x: 50 + 42 * Math.cos(a), y: 62 - 44 * Math.sin(a) };
  };
  const sun = pos(now);
  const onTimeCount = day.meals.filter((m) => m.onTime).length;
  const eatenCount = day.meals.filter((m) => m.eatenAt).length;
  return (
    <RitualCard
      title="Eat on time"
      text={
        <>
          Tap the plate when you eat — within 45 minutes of your usual time counts as on time.
          {eatenCount > 0 && <span className="font-semibold text-text"> {onTimeCount} of {eatenCount} on time.</span>}{' '}
          <button onClick={() => setEditing((e) => !e)} className="inline-flex cursor-pointer items-center gap-0.5 font-semibold text-primary">
            <Settings2 className="h-3 w-3" /> times
          </button>
        </>
      }
      bg={`linear-gradient(170deg, ${soft('#ffc98a', 40)}, ${soft('#ffe9d2', 25)})`}
    >
      {/* The day as a sun arc (6 AM → 11 PM): meal times as ticks, the sun where you are now. */}
      <div className="absolute inset-x-8 top-6 h-24">
        <svg viewBox="0 0 100 70" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
          <path d="M 8 62 A 42 44 0 0 1 92 62" fill="none" stroke="var(--text-muted)" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
        </svg>
        {day.meals.map((m) => {
          const p = pos(m.target);
          return (
            <span key={m.meal} className="absolute -translate-x-1/2 -translate-y-1/2 text-base" style={{ left: `${p.x}%`, top: `${(p.y / 70) * 100}%`, opacity: m.eatenAt ? 1 : 0.55 }} title={`${MEAL_META[m.meal].label} · ${fmtHm(m.target)}`}>
              {MEAL_META[m.meal].food}
            </span>
          );
        })}
        {date === today && (
          <span className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ffb020] shadow-[0_0_0_6px_rgba(255,176,32,0.25)]" style={{ left: `${sun.x}%`, top: `${(sun.y / 70) * 100}%` }} title="Now" />
        )}
      </div>
      <div className="absolute inset-x-2 bottom-5 grid grid-cols-3 justify-items-center">
      {day.meals.map((m) => {
        const meta = MEAL_META[m.meal];
        const eaten = Boolean(m.eatenAt);
        const diff = m.eatenAt ? minutesOf(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(m.eatenAt))) - minutesOf(m.target) : 0;
        return (
          <div key={m.meal} className="flex flex-col items-center">
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={() => write.mutate({ method: 'put', path: '/rituals/meal', body: { date, meal: m.meal, eaten: !eaten } })}
              aria-pressed={eaten}
              aria-label={`${meta.label}${eaten ? ', eaten — tap to undo' : ', tap when you eat'}`}
              className={cn('grid h-16 w-16 cursor-pointer place-items-center rounded-full border-4 text-3xl shadow-sm transition', eaten ? 'border-white bg-white' : 'border-dashed border-[#d9a25f]/70 bg-white/40 hover:bg-white/60')}
            >
              <AnimatePresence>
                {eaten && (
                  <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }}>
                    {meta.food}
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>
            <span className="mt-1 text-xs font-bold text-text">{meta.label}</span>
            <span className={cn('text-[11px] font-semibold', !eaten ? 'text-muted' : m.onTime ? 'text-success' : 'text-warning')}>
              {!eaten ? fmtHm(m.target) : m.onTime ? 'on time' : `${fmtGap(Math.abs(diff))} ${diff > 0 ? 'late' : 'early'}`}
            </span>
          </div>
        );
      })}
      </div>
      <AnimatePresence>
        {editing && <MealTimes date={date} day={day} onClose={() => setEditing(false)} />}
      </AnimatePresence>
    </RitualCard>
  );
}

function MealTimes({ date, day, onClose }: { date: string; day: RitualsDay; onClose: () => void }) {
  const write = useRitualWrite(date);
  const qc = useQueryClient();
  const [v, setV] = useState(() => Object.fromEntries(day.meals.map((m) => [m.meal, m.target])) as Record<MealId, string>);
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} className="absolute inset-x-3 bottom-3 rounded-2xl bg-surface p-3 shadow-lg">
      <p className="mb-2 text-xs font-semibold">Your usual meal times</p>
      <div className="grid grid-cols-3 gap-2">
        {(Object.keys(MEAL_META) as MealId[]).map((k) => (
          <label key={k} className="text-[11px] font-semibold text-muted">
            {MEAL_META[k].label}
            <input type="time" value={v[k]} onChange={(e) => setV((s) => ({ ...s, [k]: e.target.value }))} className="mt-0.5 h-9 w-full rounded-lg border border-border bg-surface-2 px-1.5 text-sm text-text" />
          </label>
        ))}
      </div>
      <div className="mt-2 flex justify-end gap-2">
        <button onClick={onClose} className="cursor-pointer px-2 text-xs font-semibold text-muted">
          Cancel
        </button>
        <button
          onClick={async () => {
            const day2 = await api.put<RitualsDay>(`/rituals/settings?date=${date}`, { breakfastAt: v.breakfast, lunchAt: v.lunch, dinnerAt: v.dinner });
            qc.setQueryData(ritualsKey(date), day2);
            qc.invalidateQueries({ queryKey: ['rituals'] });
            onClose();
          }}
          disabled={write.isPending}
          className="cursor-pointer rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary"
        >
          Save
        </button>
      </div>
    </motion.div>
  );
}

// ---------------------------------------------------------------- move
export function MoveCard({ date, day }: { date: string; day: RitualsDay }) {
  const write = useRitualWrite(date);
  const path = useRef<SVGPathElement>(null);
  const total = day.move.walk + day.move.exercise;
  const f = Math.min(1, total / day.move.goal);
  const [pt, setPt] = useState({ x: 22, y: 186 });
  useEffect(() => {
    const p = path.current;
    if (!p) return;
    const len = p.getTotalLength();
    const q = p.getPointAtLength(len * f);
    setPt({ x: q.x, y: q.y });
  }, [f]);
  const done = f >= 1;
  const parts = useMemo(() => [day.move.walk ? `${day.move.walk} min walking` : null, day.move.exercise ? `${day.move.exercise} min working out` : null].filter(Boolean), [day.move]);
  const add = (kind: 'walk' | 'exercise', minutes: number) => write.mutate({ method: 'post', path: '/rituals/minutes', body: { date, kind, minutes } });
  return (
    <RitualCard
      title="Move a little"
      text={
        <>
          A walk counts. So does a workout. {day.move.goal} minutes a day is plenty.
          {parts.length > 0 && <span className="font-semibold text-text"> Today: {parts.join(' · ')}.</span>}
        </>
      }
      bg={`linear-gradient(170deg, ${soft('#8fdc8a', 38)}, ${soft('#e6f7d9', 24)})`}
    >
      <p className="absolute left-5 top-4 font-display text-3xl font-bold text-text">
        {total}
        <span className="text-base font-semibold text-muted"> of {day.move.goal} min</span>
      </p>
      <svg viewBox="0 0 240 220" className="absolute inset-x-0 top-10 h-44 w-full" aria-hidden preserveAspectRatio="xMidYMid meet">
        <path ref={path} d="M22 186 C 70 186, 60 130, 110 128 S 170 150, 182 104 S 150 50, 214 40" fill="none" stroke="#6aa86a" strokeOpacity="0.25" strokeWidth="14" strokeLinecap="round" />
        <path d="M22 186 C 70 186, 60 130, 110 128 S 170 150, 182 104 S 150 50, 214 40" fill="none" stroke="#5a9a4f" strokeWidth="14" strokeLinecap="round" pathLength={1} strokeDasharray={`${f} 1`} />
        <text x="214" y="34" textAnchor="middle" fontSize="22">
          {done ? '🎉' : '🏁'}
        </text>
        <motion.text initial={false} animate={{ x: pt.x, y: pt.y - 6 }} transition={{ type: 'spring', damping: 16, stiffness: 80 }} textAnchor="middle" fontSize="24">
          🚶
        </motion.text>
      </svg>
      <div className="absolute inset-x-4 bottom-4 flex gap-2">
        <button onClick={() => add('walk', 10)} disabled={write.isPending} aria-label="Add a 10 minute walk" className="h-11 flex-1 cursor-pointer whitespace-nowrap rounded-xl bg-[#3f7d3a] px-2 text-sm font-semibold text-white shadow hover:brightness-110 disabled:opacity-70">
          🚶 +10 min
        </button>
        <button onClick={() => add('exercise', 15)} disabled={write.isPending} aria-label="Add a 15 minute workout" className="h-11 flex-1 cursor-pointer whitespace-nowrap rounded-xl bg-white/75 px-2 text-sm font-semibold text-[#2f5f2b] hover:bg-white disabled:opacity-70">
          🏋️ +15 min
        </button>
      </div>
      {total > 0 && (
        <button
          onClick={() => write.mutate({ method: 'post', path: '/rituals/minutes/undo', body: { date, kind: 'move' } })}
          aria-label="Take back the last one"
          title="Take back the last one"
          className="absolute right-4 top-4 grid h-9 w-9 cursor-pointer place-items-center rounded-xl bg-white/60 text-[#2f5f2b] hover:bg-white"
        >
          <Minus className="h-4 w-4" />
        </button>
      )}
    </RitualCard>
  );
}

const TRACK_WIDGETS = [
  { key: 'water', label: 'Keep the bowl full' },
  { key: 'breathe', label: 'Box breathing' },
  { key: 'sleep', label: 'Your sleep clock' },
  { key: 'meals', label: 'Eat on time' },
  { key: 'move', label: 'Move a little' },
] as const;
type TrackWidget = (typeof TRACK_WIDGETS)[number]['key'];
const WIDGET_KEY = 'dayvune-track-widgets';

function useTrackWidgets() {
  const [hidden, setHidden] = useState<TrackWidget[]>(() => {
    try { const v = JSON.parse(localStorage.getItem(WIDGET_KEY) ?? '[]'); return Array.isArray(v) ? v.filter((k) => TRACK_WIDGETS.some((w) => w.key === k)) : []; } catch { return []; }
  });
  const toggle = (key: TrackWidget) => setHidden((h) => {
    const next = h.includes(key) ? h.filter((k) => k !== key) : [...h, key];
    try { localStorage.setItem(WIDGET_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    return next;
  });
  return { hidden, toggle };
}

export function RitualCards({ date }: { date: string }) {
  const q = useRituals(date);
  const { hidden, toggle } = useTrackWidgets();
  const [customizing, setCustomizing] = useState(false);
  const header = (
    <div className="relative mb-3 flex items-center justify-between">
      <h2 className="font-display text-2xl font-semibold">Today's trackers</h2>
      <button onClick={() => setCustomizing((v) => !v)} aria-expanded={customizing} className="flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-muted transition duration-150 hover:text-text active:scale-[0.98]">
        <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} /> Customize
      </button>
      {customizing && (
        <div className="absolute right-0 top-full z-20 mt-2 w-60 rounded-2xl border border-border bg-surface p-3 shadow-[var(--shadow-soft)]" role="group" aria-label="Show or hide tracker cards">
          <p className="mb-2 text-xs text-muted">Pin the cards you use; hide the rest.</p>
          {TRACK_WIDGETS.map((w) => (
            <label key={w.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
              <input type="checkbox" checked={!hidden.includes(w.key)} onChange={() => toggle(w.key)} className="h-4 w-4 accent-[var(--primary)]" /> {w.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
  if (q.isLoading || !q.data)
    return (<section>{header}<div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => (<div key={i} className="h-72 animate-pulse rounded-3xl bg-surface-2" />))}</div></section>);
  const day = q.data;
  const cards: Record<TrackWidget, ReactNode> = {
    water: <WaterCard date={date} day={day} />, breathe: <BreatheCard date={date} day={day} />,
    sleep: <SleepCard date={date} day={day} />, meals: <MealsCard date={date} day={day} />, move: <MoveCard date={date} day={day} />,
  };
  const visible = TRACK_WIDGETS.filter((w) => !hidden.includes(w.key));
  return (
    <section>
      {header}
      {visible.length ? (
        <div className="grid gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">{visible.map((w) => <div key={w.key}>{cards[w.key]}</div>)}</div>
      ) : (
        <p className="rounded-2xl border border-border bg-surface p-4 text-sm text-muted">All tracker cards are hidden — tap Customize to bring some back.</p>
      )}
    </section>
  );
}
