import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { addDays, localTime, type EventOccurrence } from '@lp/shared';
import { fmtDate, fmtTime, monthMatrix } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { categoryColor, clipToDay, KIND_EMOJI, layoutDay } from './utils';

const HOUR_PX = 48;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface ViewProps {
  byDate: Map<string, EventOccurrence[]>;
  today: string;
  focus: string;
  tz: string;
  onSelectEvent: (o: EventOccurrence) => void;
  onSelectDate: (d: string) => void;
}

function Chip({ o, tz, onClick }: { o: EventOccurrence; tz: string; onClick: () => void }) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="flex w-full min-w-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-left text-[11px] font-semibold leading-tight text-white hover:brightness-110"
      style={{ background: categoryColor(o.category) }}
      title={o.title}
    >
      <span className="truncate [text-shadow:0_1px_1px_rgba(0,0,0,.3)]">
        {!o.allDay && <span className="opacity-90">{fmtTime(o.occurrenceStart, tz)} </span>}
        {KIND_EMOJI[o.kind]} {o.title}
      </span>
    </button>
  );
}

export function MonthView({ byDate, today, focus, tz, onSelectEvent, onSelectDate }: ViewProps) {
  const [y, m] = focus.split('-').map(Number);
  const days = monthMatrix(y!, m!);
  const month = focus.slice(0, 7);
  return (
    <div className="card overflow-hidden p-0">
      <div className="grid grid-cols-7 border-b border-border bg-surface-2 text-center text-xs font-semibold text-muted">
        {WEEKDAYS.map((d) => (
          <div key={d} className="py-2">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const items = byDate.get(d) ?? [];
          const photos = items.flatMap((o) => o.photos).filter((p, i, a) => a.findIndex((x) => x.id === p.id) === i);
          const inMonth = d.startsWith(month);
          return (
            <div
              key={d}
              role="button"
              tabIndex={0}
              onClick={() => onSelectDate(d)}
              onKeyDown={(e) => e.key === 'Enter' && onSelectDate(d)}
              aria-label={`${fmtDate(d)}, ${items.length} events`}
              className={cn(
                'relative min-h-20 cursor-pointer border-b border-r border-border p-1 transition hover:bg-surface-2 sm:min-h-28 sm:p-1.5',
                !inMonth && 'opacity-45',
                d === focus && 'bg-primary-soft',
              )}
            >
              <div className="mb-1 flex items-center justify-between">
                <span className={cn('stat grid h-6 w-6 place-items-center rounded-full text-xs font-bold', d === today && 'bg-primary text-on-primary')}>{Number(d.slice(8))}</span>
                {photos[0] && <img src={photos[0].thumbUrl} alt={photos[0].caption ?? 'Memory'} className="h-6 w-6 rounded-md object-cover ring-2 ring-surface sm:h-8 sm:w-8" loading="lazy" />}
              </div>
              <div className="hidden flex-col gap-0.5 sm:flex">
                {items.slice(0, 3).map((o) => (
                  <Chip key={`${o.id}${o.occurrenceStart}`} o={o} tz={tz} onClick={() => onSelectEvent(o)} />
                ))}
                {items.length > 3 && <span className="px-1 text-[10px] font-semibold text-muted">+{items.length - 3} more</span>}
              </div>
              <div className="flex flex-wrap gap-0.5 sm:hidden">
                {items.slice(0, 4).map((o) => (
                  <span key={`${o.id}${o.occurrenceStart}`} className="h-1.5 w-1.5 rounded-full" style={{ background: categoryColor(o.category) }} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DayColumn({ date, items, tz, onSelectEvent }: { date: string; items: EventOccurrence[]; tz: string; onSelectEvent: (o: EventOccurrence) => void }) {
  const timed = items.filter((o) => !o.allDay);
  const placed = layoutDay(timed.map((o) => ({ item: o, ...clipToDay(o, date, tz) })));
  return (
    <div className="relative border-l border-border" style={{ height: 24 * HOUR_PX }}>
      {Array.from({ length: 24 }, (_, h) => (
        <div key={h} className="absolute inset-x-0 border-t border-border/60" style={{ top: h * HOUR_PX }} />
      ))}
      {placed.map((p) => (
        <motion.button
          key={`${p.item.id}${p.item.occurrenceStart}`}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          onClick={() => onSelectEvent(p.item)}
          className="absolute cursor-pointer overflow-hidden rounded-lg px-1.5 py-1 text-left text-[11px] font-semibold leading-tight text-white shadow-sm hover:brightness-110"
          style={{
            top: (p.top / 60) * HOUR_PX + 1,
            height: (p.height / 60) * HOUR_PX - 2,
            left: `calc(${(p.lane / p.lanes) * 100}% + 2px)`,
            width: `calc(${100 / p.lanes}% - 4px)`,
            background: categoryColor(p.item.category),
          }}
        >
          <span className="block truncate [text-shadow:0_1px_1px_rgba(0,0,0,.3)]">
            {KIND_EMOJI[p.item.kind]} {p.item.title}
          </span>
          <span className="block truncate opacity-90">
            {localTime(new Date(p.item.occurrenceStart), tz)}–{localTime(new Date(p.item.occurrenceEnd), tz)}
          </span>
        </motion.button>
      ))}
    </div>
  );
}

export function TimeGridView({ days, byDate, today, tz, onSelectEvent, onSelectDate }: Omit<ViewProps, 'focus'> & { days: string[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 7 * HOUR_PX });
  }, [days[0]]);
  const anyAllDay = days.some((d) => (byDate.get(d) ?? []).some((o) => o.allDay));
  const cols = { gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` };
  return (
    <div className="card overflow-hidden p-0">
      <div className="grid border-b border-border bg-surface-2" style={cols}>
        <div />
        {days.map((d) => (
          <button key={d} onClick={() => onSelectDate(d)} className="cursor-pointer py-2 text-center">
            <span className="block text-[11px] font-semibold uppercase text-muted">{fmtDate(d, { weekday: 'short' })}</span>
            <span className={cn('stat mx-auto mt-0.5 grid h-7 w-7 place-items-center rounded-full text-sm font-bold', d === today && 'bg-primary text-on-primary')}>{Number(d.slice(8))}</span>
          </button>
        ))}
      </div>
      {anyAllDay && (
        <div className="grid border-b border-border" style={cols}>
          <div className="px-1 py-1.5 text-right text-[10px] font-semibold text-muted">all-day</div>
          {days.map((d) => (
            <div key={d} className="flex flex-col gap-0.5 border-l border-border p-1">
              {(byDate.get(d) ?? [])
                .filter((o) => o.allDay)
                .map((o) => (
                  <Chip key={`${o.id}${o.occurrenceStart}`} o={o} tz={tz} onClick={() => onSelectEvent(o)} />
                ))}
            </div>
          ))}
        </div>
      )}
      <div ref={scroller} className="scroll-thin max-h-[65vh] overflow-y-auto">
        <div className="grid" style={cols}>
          <div className="relative" style={{ height: 24 * HOUR_PX }}>
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="stat absolute right-1.5 -translate-y-1/2 text-[10px] text-muted" style={{ top: h * HOUR_PX }}>
                {h === 0 ? '' : `${String(h).padStart(2, '0')}:00`}
              </span>
            ))}
          </div>
          {days.map((d) => (
            <DayColumn key={d} date={d} items={byDate.get(d) ?? []} tz={tz} onSelectEvent={onSelectEvent} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function YearView({ byDate, today, focus, onSelectDate }: Omit<ViewProps, 'tz' | 'onSelectEvent'>) {
  const year = Number(focus.slice(0, 4));
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 12 }, (_, i) => {
        const month = `${year}-${String(i + 1).padStart(2, '0')}`;
        const days = monthMatrix(year, i + 1);
        return (
          <div key={month} className="card p-3">
            <p className="mb-2 font-display text-sm font-bold">{fmtDate(`${month}-01`, { month: 'long' })}</p>
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {WEEKDAYS.map((w) => (
                <span key={w} className="text-[9px] font-semibold text-muted">
                  {w[0]}
                </span>
              ))}
              {days.map((d) => {
                const n = (byDate.get(d) ?? []).length;
                const inMonth = d.startsWith(month);
                return (
                  <button
                    key={d}
                    onClick={() => onSelectDate(d)}
                    disabled={!inMonth}
                    aria-label={inMonth ? `${fmtDate(d)}${n ? `, ${n} events` : ''}` : undefined}
                    className={cn('stat relative grid aspect-square cursor-pointer place-items-center rounded-md text-[11px]', !inMonth && 'invisible', d === today && 'bg-primary font-bold text-on-primary', inMonth && d !== today && 'hover:bg-surface-2')}
                  >
                    {Number(d.slice(8))}
                    {n > 0 && inMonth && <span className="absolute bottom-0.5 h-1 w-1 rounded-full" style={{ background: d === today ? 'var(--on-primary)' : 'var(--accent)' }} />}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function weekDays(start: string) {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}
