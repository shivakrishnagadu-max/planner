/**
 * Week skyline — the week as seven little buildings. A building's height is how many hours are
 * booked that day (overlapping events count once); each lit window is one timed event in its
 * category colour, and all-day events fly as a flag on the roof. Tap a building to open that day.
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import { Building2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { qk } from '@/hooks/useMe';
import { fmtDate } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { soft } from '../money/MoneyVisuals';
import { addDays, weekStart, type EventOccurrence } from './calendarMath';
import { categoryColor, clipToDay, groupByDate } from './utils';

const W = 720;
const GROUND = 168;
const SLOT = W / 7;
const BW = 66; // building width
const COLS = 3;
const WIN_W = 12;
const WIN_H = 9;
const ROW = 15;

/** Booked minutes in a day: the union of its timed events, so overlaps count once. */
function bookedMinutes(items: EventOccurrence[], date: string, tz: string) {
  const spans = items
    .filter((o) => !o.allDay)
    .map((o) => clipToDay(o, date, tz))
    .sort((a, b) => a.startMin - b.startMin);
  let total = 0;
  let curS = -1;
  let curE = -1;
  for (const s of spans) {
    if (s.startMin > curE) {
      if (curE > curS) total += curE - curS;
      curS = s.startMin;
      curE = s.endMin;
    } else curE = Math.max(curE, s.endMin);
  }
  if (curE > curS) total += curE - curS;
  return Math.min(total, 1440);
}

const hoursLabel = (m: number) => (m === 0 ? 'free' : m < 60 ? `${m} min` : `${Math.round((m / 60) * 2) / 2} h`);

export function WeekSkyline({ focus, today, tz, onOpenDay, onShift }: { focus: string; today: string; tz: string; onOpenDay: (d: string) => void; onShift: (days: number) => void }) {
  const reduce = useReducedMotion();
  const from = weekStart(focus);
  const to = addDays(from, 6);
  const events = useQuery({
    queryKey: qk.events(from, to),
    queryFn: () => api.get<EventOccurrence[]>(`/calendar/events${qs({ from, to })}`),
    placeholderData: (prev) => prev,
  });

  const days = useMemo(() => {
    const byDate = groupByDate(events.data ?? [], tz);
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(from, i);
      const items = byDate.get(date) ?? [];
      const timed = items.filter((o) => !o.allDay).sort((a, b) => a.occurrenceStart.localeCompare(b.occurrenceStart));
      return { date, timed, allDay: items.filter((o) => o.allDay), minutes: bookedMinutes(items, date, tz) };
    });
  }, [events.data, from, tz]);

  // Scale to the busiest day (at least 4 h), so a light week still reads as a skyline.
  const maxMin = Math.max(4 * 60, ...days.map((d) => d.minutes));
  const busy = days.filter((d) => d.minutes > 0);
  const busiest = busy.length ? busy.reduce((a, b) => (b.minutes > a.minutes ? b : a)) : null;
  const upcoming = days.filter((d) => d.date >= today);
  const freest = upcoming.length > 1 && busy.length ? upcoming.reduce((a, b) => (b.minutes < a.minutes ? b : a)) : null;
  const dayName = (d: string) => fmtDate(d, { weekday: 'long' });

  let story: string;
  if (events.isLoading) story = 'Building your week…';
  else if (!busy.length && !days.some((d) => d.allDay.length)) story = 'A wide-open week — nothing booked yet.';
  else {
    story = busiest ? `Busiest: ${dayName(busiest.date)} (${hoursLabel(busiest.minutes)} booked)` : 'Only all-day plans this week';
    if (freest && freest.date !== busiest?.date) story += ` · Most room: ${dayName(freest.date)}${freest.minutes === 0 ? ', totally free' : ''}`;
  }

  const eventCount = days.reduce((n, d) => n + d.timed.length + d.allDay.length, 0);
  const [manual, setManual] = useState<boolean | null>(null);
  useEffect(() => setManual(null), [from]);
  const expanded = manual ?? (events.isLoading || eventCount >= 2);
  const summary = eventCount === 0
    ? 'A wide-open week — nothing booked yet'
    : eventCount === 1
      ? 'A wide-open week — just 1 thing booked'
      : story;

  return (
    <section
      className="relative mb-4 overflow-hidden rounded-3xl border border-border shadow-sm"
      style={{ background: `linear-gradient(180deg, ${soft('var(--primary)', 22)}, ${soft('var(--accent)', 10)} 70%, var(--surface))` }}
      aria-label="Week skyline"
    >
      <div className={cn('flex flex-wrap items-center gap-2 px-4 pt-3', !expanded && 'pb-3')}>
        <Building2 className="h-4 w-4 text-primary" />
        <h3 className="font-display text-sm font-bold">
          Week of {fmtDate(from, { day: 'numeric', month: 'short' })}
        </h3>
        <span className="flex-1 sm:hidden" />
        <p className="order-last min-w-0 basis-full text-xs text-muted sm:order-none sm:flex-1 sm:basis-0 sm:truncate" aria-live="polite">
          {expanded ? story : summary}
        </p>
        <button
          onClick={() => setManual(!expanded)}
          aria-expanded={expanded}
          className="flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-primary transition-all duration-150 ease-out hover:bg-surface-2 active:scale-[0.98]"
        >
          {expanded ? 'Hide skyline' : 'Show skyline'}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} /> : <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />}
        </button>
        <div className="flex gap-1">
          <button onClick={() => onShift(-7)} aria-label="Previous week" className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg hover:bg-surface-2">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button onClick={() => onShift(7)} aria-label="Next week" className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg hover:bg-surface-2">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      {expanded && (<>
      <svg viewBox={`0 16 ${W} ${GROUND - 10}`} className="block w-full" role="group" aria-label={`Week of ${fmtDate(from)}`}>
        {/* a few stars */}
        {[40, 150, 260, 390, 470, 610, 690].map((x, i) => (
          <circle key={x} cx={x} cy={24 + ((i * 23) % 36)} r={i % 2 ? 1.3 : 1.8} style={{ fill: 'var(--text)' }} opacity={0.18} />
        ))}
        {/* ground */}
        <rect x="0" y={GROUND} width={W} height={42} style={{ fill: soft('var(--text)', 6) }} />
        <line x1="0" x2={W} y1={GROUND} y2={GROUND} style={{ stroke: 'var(--text)' }} strokeOpacity={0.2} strokeWidth={1.5} />

        {days.map((d, i) => {
          const n = Math.min(d.timed.length, COLS * 6);
          const h = Math.max(24 + (d.minutes / maxMin) * 100, 22 + ROW * Math.ceil(n / COLS));
          const x = i * SLOT + (SLOT - BW) / 2;
          const top = GROUND - h;
          const rows = Math.max(0, Math.floor((h - 22) / ROW));
          const isToday = d.date === today;
          const past = d.date < today;
          const label = `${fmtDate(d.date, { weekday: 'long', day: 'numeric', month: 'short' })}: ${d.timed.length + d.allDay.length} event${d.timed.length + d.allDay.length === 1 ? '' : 's'}, ${hoursLabel(d.minutes)}${d.minutes ? ' booked' : ''}. Open the day.`;
          const windows = Array.from({ length: rows * COLS }, (_, k) => k);
          return (
            <g
              key={d.date}
              role="button"
              tabIndex={0}
              aria-label={label}
              onClick={() => onOpenDay(d.date)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenDay(d.date);
                }
              }}
              className="cursor-pointer outline-none [&:focus-visible_.bldg]:stroke-[3]"
              opacity={past ? 0.55 : 1}
            >
              <title>{label}</title>
              {/* hit area */}
              <rect x={i * SLOT} y={0} width={SLOT} height={GROUND + 6} fill="transparent" />
              <motion.g
                key={`${d.date}-${d.minutes}-${n}`}
                initial={reduce ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ type: 'spring', stiffness: 120, damping: 15, delay: reduce ? 0 : i * 0.05 }}
                whileHover={reduce ? undefined : { y: -3 }}
                style={{ originX: 0.5, originY: 1, transformBox: 'fill-box' }}
              >
                <rect
                  className="bldg"
                  x={x}
                  y={top}
                  width={BW}
                  height={h}
                  rx={4}
                  style={{ fill: isToday ? soft('var(--primary)', 45) : soft('var(--text)', 14), stroke: isToday ? 'var(--primary)' : 'var(--text)' }}
                  strokeOpacity={isToday ? 1 : 0.25}
                  strokeWidth={isToday ? 2 : 1.2}
                />
                {/* roof ledge */}
                <rect x={x - 3} y={top - 3} width={BW + 6} height={5} rx={2} style={{ fill: isToday ? 'var(--primary)' : soft('var(--text)', 30) }} />
                {windows.map((k) => {
                  const ev = d.timed[k];
                  const cx = x + 9 + (k % COLS) * ((BW - 18 - WIN_W) / (COLS - 1));
                  const cy = top + 10 + Math.floor(k / COLS) * ROW;
                  return (
                    <rect
                      key={k}
                      x={cx}
                      y={cy}
                      width={WIN_W}
                      height={WIN_H}
                      rx={1.5}
                      style={{ fill: ev ? categoryColor(ev.category) : soft('var(--text)', 22) }}
                      opacity={ev ? 1 : 0.5}
                    >
                      {ev && <title>{ev.title}</title>}
                    </rect>
                  );
                })}
                {/* door */}
                <rect x={x + BW / 2 - 6} y={GROUND - 13} width={12} height={13} rx={2} style={{ fill: soft('var(--text)', 40) }} />
                {/* all-day plans fly as flags */}
                {d.allDay.slice(0, 2).map((o, k) => (
                  <g key={o.id + k} transform={`translate(${x + 12 + k * 26}, ${top - 3})`}>
                    <line x1={0} x2={0} y1={0} y2={-22} style={{ stroke: 'var(--text)' }} strokeOpacity={0.5} strokeWidth={1.5} />
                    <motion.path
                      d="M0 -22 L16 -17 L0 -12 Z"
                      style={{ fill: categoryColor(o.category) }}
                      animate={reduce ? undefined : { skewY: [0, -6, 0] }}
                      transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut', delay: k * 0.4 }}
                    >
                      <title>{o.title} (all day)</title>
                    </motion.path>
                  </g>
                ))}
                {/* today's antenna light */}
                {isToday && (
                  <g transform={`translate(${x + BW - 12}, ${top - 3})`}>
                    <line x1={0} x2={0} y1={0} y2={-14} style={{ stroke: 'var(--primary)' }} strokeWidth={2} />
                    <motion.circle
                      cy={-16}
                      r={3}
                      style={{ fill: 'var(--primary)' }}
                      animate={reduce ? undefined : { opacity: [1, 0.3, 1] }}
                      transition={{ duration: 1.6, repeat: Infinity }}
                    />
                  </g>
                )}
              </motion.g>
            </g>
          );
        })}
      </svg>
      {/* Day labels as text (not SVG), so they stay readable on a phone. */}
      <div aria-hidden className="grid grid-cols-[repeat(7,minmax(0,1fr))] pb-2.5 pt-1 text-center" style={{ background: soft('var(--text)', 6) }}>
        {days.map((d) => (
          <div key={d.date} onClick={() => onOpenDay(d.date)} className={cn('min-w-0 cursor-pointer px-0.5 leading-tight', d.date < today && 'opacity-55')}>
            <span className={cn('block text-[11px] font-semibold sm:text-xs', d.date === today ? 'text-primary' : 'text-text')}>
              {fmtDate(d.date, { weekday: 'short' })} {Number(d.date.slice(8))}
            </span>
            <span className="block text-[10px] text-muted sm:text-[11px]">{hoursLabel(d.minutes)}</span>
          </div>
        ))}
      </div>
      </>)}
    </section>
  );
}
