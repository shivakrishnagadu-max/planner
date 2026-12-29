import { useRef, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion } from 'framer-motion';
import { Info } from 'lucide-react';
import { ANCHORS, DAY_PERIOD_LABEL, completeCue, findAnchor, type Cue, type DayPeriod } from '@lp/shared';
import { cn } from '@/lib/cn';

const PERIODS = Object.entries(DAY_PERIOD_LABEL) as [DayPeriod, string][];

function Segments<T extends string>({ label, value, onChange, options }: { label: string; value: T | null; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-2xl bg-surface-2 p-1">
      {options.map(([v, t]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cn('min-h-9 cursor-pointer rounded-xl px-3.5 text-sm font-semibold transition', value === v ? 'bg-surface shadow-sm' : 'text-muted')}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

/** "Attach it to a moment": After I [moment], I will [habit]. The top of the habit window. */
export function HabitMoment({ name, onName, cue, onCue }: { name: string; onName: (v: string) => void; cue: Cue; onCue: (c: Cue) => void }) {
  const [info, setInfo] = useState(false);
  const [arc, setArc] = useState<string | null>(null);
  const reduce = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);

  /** Vune hops from the chip to the habit along a dotted arc. */
  const hop = (chip: HTMLElement) => {
    if (reduce || !box.current || !field.current) return;
    const b = box.current.getBoundingClientRect();
    const c = chip.getBoundingClientRect();
    const f = field.current.getBoundingClientRect();
    const [x0, y0] = [c.left + c.width / 2 - b.left, c.top - b.top];
    const [x2, y2] = [f.left + f.width / 2 - b.left, f.top + f.height / 2 - b.top];
    const [x1, y1] = [(x0 + x2) / 2, Math.min(y0, y2) - 70];
    const at = (p0: number, p1: number, p2: number, t: number) => (1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2;
    setArc(`M${x0} ${y0}Q${x1} ${y1} ${x2} ${y2}`);
    animate(0, 1, {
      duration: 0.4,
      ease: 'easeOut',
      onUpdate: (t) => {
        x.set(at(x0, x1, x2, t) - 22);
        y.set(at(y0, y1, y2, t) - 34);
      },
      onComplete: () => setTimeout(() => setArc(null), 120),
    });
  };

  const known = findAnchor(cue.anchorRoutine);
  const own = cue.anchorRoutine && !known ? cue.anchorRoutine : null;
  const chips = [...(own ? [own] : []), ...ANCHORS.map((a) => a.routine)];
  const isTime = cue.cueType === 'time';
  const isAnytime = cue.cueType === 'anytime';

  return (
    <div ref={box} className="relative grid gap-3">
      <div className="flex items-center gap-1.5">
        <h3 className="font-display text-lg font-bold">Attach it to a moment</h3>
        <button
          type="button"
          aria-label="About habit stacking"
          aria-expanded={info}
          onClick={() => setInfo((v) => !v)}
          className="cursor-pointer rounded-lg p-1.5 text-muted hover:text-primary"
        >
          <Info className="h-4 w-4" />
        </button>
      </div>
      {info && (
        <p role="note" className="rounded-xl bg-primary-soft p-3 text-xs">
          Habit stacking, from <em>Atomic Habits</em> by James Clear — linking a new habit to something you already do makes it effortless to remember.
        </p>
      )}
      <div>
        <Segments
          label="Cue"
          value={cue.cueType}
          onChange={(m) => m !== cue.cueType && onCue(completeCue(m === 'time' ? { cueType: 'time', cueTime: '07:00', dayPeriod: cue.dayPeriod } : { cueType: m, dayPeriod: cue.dayPeriod }))}
          options={[
            ['routine', 'After a routine'],
            ['time', 'At a time'],
            ['anytime', 'Anytime'],
          ]}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 font-display text-base font-semibold">
        {isAnytime ? (
          <>Anytime today</>
        ) : isTime ? (
          <>
            At{' '}
            <input
              type="time"
              aria-label="Time"
              value={cue.cueTime ?? '07:00'}
              onChange={(e) => e.target.value && onCue(completeCue({ cueType: 'time', cueTime: e.target.value }))}
              className="h-10 rounded-lg bg-surface-2 px-2"
            />
          </>
        ) : (
          <>
            {own ? 'After' : 'After I'}{' '}
            <span className={cn('rounded-lg bg-primary-soft px-2.5 py-1', cue.anchorRoutine ? 'text-primary' : 'text-muted')}>{known?.verb ?? own ?? 'pick a daily moment'}</span>
          </>
        )}
        , I will{' '}
        <input
          ref={field}
          aria-label="Your habit"
          maxLength={120}
          value={name}
          onChange={(e) => onName(e.target.value)}
          placeholder="your habit"
          className="h-10 w-full max-w-60 rounded-t-lg border-b-2 border-primary bg-primary-soft px-3 text-base font-semibold"
        />
      </div>
      {!isTime && !isAnytime && (
        <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-2" role="group" aria-label="Daily moments">
          {chips.map((routine) => {
            const on = cue.anchorRoutine === routine || known?.routine === routine;
            return (
              <button
                key={routine}
                type="button"
                aria-pressed={on}
                onClick={(e) => {
                  // Tapping the picked moment again lets go of it.
                  onCue(
                    completeCue({
                      cueType: 'routine',
                      anchorRoutine: on ? null : routine,
                    }),
                  );
                  if (!on) hop(e.currentTarget);
                }}
                className={cn(
                  'min-h-10 shrink-0 cursor-pointer rounded-full border px-3.5 text-sm font-semibold',
                  on ? 'border-primary bg-primary-soft' : 'border-border bg-surface',
                )}
              >
                {routine}
              </button>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted">
        {isAnytime ? (
          'No stacking needed — do it whenever it fits your day.'
        ) : (
          <>
            Habit stacking, from <em>Atomic Habits</em> by James Clear — link a new habit to something you already do, so you remember it effortlessly.
          </>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-muted">Show it in</span>
        <Segments label="Part of the day" value={cue.dayPeriod} onChange={(dayPeriod) => onCue({ ...cue, dayPeriod })} options={PERIODS} />
      </div>
      {arc && (
        <div className="pointer-events-none absolute inset-0 z-10" aria-hidden>
          <svg className="h-full w-full overflow-visible">
            <path d={arc} fill="none" stroke="#A78BFA" strokeWidth={4} strokeLinecap="round" strokeDasharray="1 11" />
          </svg>
          <motion.img src="/mascot.svg" alt="" className="absolute left-0 top-0 h-11 w-11" style={{ x, y }} />
        </div>
      )}
    </div>
  );
}
