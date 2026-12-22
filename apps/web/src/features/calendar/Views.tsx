import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { addDays, localTime, type EventOccurrence } from '@lp/shared';
import { fmtDate, fmtTime, monthMatrix } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { categoryColor, clipToDay, KIND_EMOJI, layoutDay, minutesOf, slotToLocal } from './utils';

/** Tall enough that a 30-minute slot is an easy tap target. */
const HOUR_PX = 56;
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

export function MonthView({ byDate, today, focus, tz, onSelectEvent, onSelectDate, onAdd }: ViewProps & { onAdd?: (d: string) => void }) {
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
              onDoubleClick={() => onAdd?.(d)}
              onKeyDown={(e) => e.key === 'Enter' && onSelectDate(d)}
              aria-label={`${fmtDate(d)}, ${items.length} events`}
              aria-pressed={d === focus}
              className={cn(
                'relative min-h-16 cursor-pointer select-none border-b border-r border-border p-1 transition hover:bg-surface-2 sm:min-h-28 sm:p-1.5',
                !inMonth && 'opacity-45',
                d === focus && 'bg-primary-soft ring-2 ring-inset ring-primary',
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

const SNAP = 30; // minutes

/**
 * One day of the time grid. Empty space is selectable: with a mouse, press and drag to pick a
 * range; on touch, tap a slot (dragging scrolls as usual). Either opens "New event" for that slot.
 */
function DayColumn({
  date,
  items,
  tz,
  isToday,
  onSelectEvent,
  onCreate,
}: {
  date: string;
  items: EventOccurrence[];
  tz: string;
  isToday: boolean;
  onSelectEvent: (o: EventOccurrence) => void;
  onCreate?: (startMin: number, endMin: number) => void;
}) {
  const timed = items.filter((o) => !o.allDay);
  const placed = layoutDay(timed.map((o) => ({ item: o, ...clipToDay(o, date, tz) })));
  const col = useRef<HTMLDivElement>(null);
  const drag = useRef<{ start: number; x: number; y: number; t: number; mouse: boolean } | null>(null);
  const [sel, setSel] = useState<{ a: number; b: number } | null>(null);
  const minuteAt = (clientY: number) => {
    const r = col.current!.getBoundingClientRect();
    const m = Math.floor((((clientY - r.top) / HOUR_PX) * 60) / SNAP) * SNAP;
    return Math.min(24 * 60 - SNAP, Math.max(0, m));
  };
  const nowMin = isToday ? minutesOf(localTime(new Date(), tz)) : -1;

  return (
    <div
      ref={col}
      className={cn('relative select-none border-l border-border', onCreate && 'cursor-cell')}
      style={{ height: 24 * HOUR_PX }}
      onPointerDown={(e) => {
        if (!onCreate || e.target !== e.currentTarget || e.button > 0) return;
        const m = minuteAt(e.clientY);
        drag.current = { start: m, x: e.clientX, y: e.clientY, t: Date.now(), mouse: e.pointerType === 'mouse' };
        if (e.pointerType === 'mouse') {
          e.currentTarget.setPointerCapture(e.pointerId);
          setSel({ a: m, b: m + SNAP });
        }
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d?.mouse) return;
        const m = minuteAt(e.clientY);
        setSel({ a: Math.min(d.start, m), b: Math.max(d.start, m) + SNAP });
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (!d || !onCreate) return;
        if (!d.mouse) {
          // A tap, not a scroll.
          if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8 && Date.now() - d.t < 600) onCreate(d.start, d.start + 60);
          return;
        }
        const s = sel;
        setSel(null);
        if (s) onCreate(s.a, s.b - s.a <= SNAP ? s.a + 60 : s.b);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setSel(null);
      }}
    >
      {Array.from({ length: 24 }, (_, h) => (
        <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-border/60" style={{ top: h * HOUR_PX }}>
          <div className="absolute inset-x-0 border-t border-dashed border-border/30" style={{ top: HOUR_PX / 2 }} />
        </div>
      ))}
      {sel && (
        <div className="pointer-events-none absolute inset-x-1 z-10 rounded-lg border-2 border-primary bg-primary-soft/70 px-1.5 py-0.5 text-[11px] font-semibold text-primary" style={{ top: (sel.a / 60) * HOUR_PX, height: ((sel.b - sel.a) / 60) * HOUR_PX }}>
          {slotToLocal(date, sel.a).slice(11)}–{slotToLocal(date, sel.b).slice(11)}
        </div>
      )}
      {nowMin >= 0 && (
        <div className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-danger" style={{ top: (nowMin / 60) * HOUR_PX }} aria-hidden>
          <span className="absolute -left-1.5 -top-1.5 h-3 w-3 rounded-full bg-danger" />
        </div>
      )}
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

export function TimeGridView({
  days,
  byDate,
  today,
  tz,
  onSelectEvent,
  onSelectDate,
  onCreate,
}: Omit<ViewProps, 'focus'> & { days: string[]; onCreate?: (date: string, startMin: number, endMin: number) => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  // Open at the current time when today is visible, otherwise at 7:00.
  useEffect(() => {
    const nowH = minutesOf(localTime(new Date(), tz)) / 60;
    const top = days.includes(today) ? Math.max(0, nowH - 1.5) : 7;
    scroller.current?.scrollTo({ top: top * HOUR_PX });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days[0], days.length]);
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
            <DayColumn
              key={d}
              date={d}
              items={byDate.get(d) ?? []}
              tz={tz}
              isToday={d === today}
              onSelectEvent={onSelectEvent}
              onCreate={onCreate ? (a, b) => onCreate(d, a, b) : undefined}
            />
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

/** Small month grid for picking a day: dots for days with plans, ring for today. */
function MiniMonth({ month, byDate, today, selected, onPick, onMonth }: { month: string; byDate: Map<string, EventOccurrence[]>; today: string; selected: string; onPick: (d: string) => void; onMonth: (delta: -1 | 1) => void }) {
  const [y, m] = month.split('-').map(Number);
  const days = monthMatrix(y!, m!);
  return (
    <div className="card p-3">
      <div className="mb-2 flex items-center justify-between">
        <button onClick={() => onMonth(-1)} aria-label="Previous month" className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg hover:bg-surface-2">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <p className="font-display text-sm font-bold">{fmtDate(`${month}-01`, { month: 'long', year: 'numeric' })}</p>
        <button onClick={() => onMonth(1)} aria-label="Next month" className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg hover:bg-surface-2">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {WEEKDAYS.map((w) => (
          <span key={w} className="pb-1 text-[10px] font-semibold text-muted">
            {w.slice(0, 2)}
          </span>
        ))}
        {days.map((d) => {
          const n = (byDate.get(d) ?? []).length;
          const inMonth = d.startsWith(month);
          const sel = d === selected;
          return (
            <button
              key={d}
              onClick={() => onPick(d)}
              aria-label={`${fmtDate(d)}${n ? `, ${n} event${n === 1 ? '' : 's'}` : ''}`}
              aria-pressed={sel}
              className={cn(
                'stat relative grid aspect-square cursor-pointer place-items-center rounded-lg text-xs font-semibold transition',
                !inMonth && 'text-muted/50',
                sel ? 'bg-primary text-on-primary' : 'hover:bg-surface-2',
                d === today && !sel && 'ring-2 ring-inset ring-primary',
              )}
            >
              {Number(d.slice(8))}
              {n > 0 && <span className="absolute bottom-1 h-1 w-1 rounded-full" style={{ background: sel ? 'var(--on-primary)' : 'var(--accent)' }} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Agenda: every day as one scrollable list (sticky date headers, "+" on each day) next to a mini
 * month. Tap a date in the mini month to jump there; scroll the list and the mini month follows.
 */
export function AgendaView({
  from,
  to,
  byDate,
  today,
  focus,
  tz,
  onSelectEvent,
  onAdd,
  onPick,
  onMore,
  onEarlier,
}: {
  onEarlier: () => void;
  from: string;
  to: string;
  byDate: Map<string, EventOccurrence[]>;
  today: string;
  focus: string;
  tz: string;
  onSelectEvent: (o: EventOccurrence) => void;
  onAdd: (d: string) => void;
  onPick: (d: string) => void;
  onMore: () => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(focus);
  const [miniMonth, setMiniMonth] = useState(focus.slice(0, 7));
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const wide = typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches;

  // The list starts on the picked day, so nothing needs to jump: just return to its top.
  useEffect(() => {
    if (wide) list.current?.scrollTo({ top: 0 });
    setVisible(focus);
    setMiniMonth(focus.slice(0, 7));
  }, [focus, from, wide]);

  // Follow scrolling: the first day whose block is still on screen drives the mini month.
  useEffect(() => {
    const scroller: HTMLElement | Window = wide && list.current ? list.current : window;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const top = wide && list.current ? list.current.getBoundingClientRect().top : 72; // under the sticky app bar
        const sections = list.current?.querySelectorAll<HTMLElement>('[data-day]') ?? [];
        for (const s of sections) {
          if (s.getBoundingClientRect().bottom > top + 24) {
            const d = s.dataset.day!;
            setVisible(d);
            setMiniMonth(d.slice(0, 7));
            break;
          }
        }
      });
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener('scroll', onScroll);
    };
  }, [wide, from, to]);

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start">
      <div className="lg:sticky lg:top-20">
        <MiniMonth
          month={miniMonth}
          byDate={byDate}
          today={today}
          selected={visible}
          onPick={onPick}
          onMonth={(delta) => {
            const [y, m] = miniMonth.split('-').map(Number);
            const idx = y! * 12 + (m! - 1) + delta;
            const target = `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
            // Browsing the mini month doesn't move the list; tapping a date does.
            setMiniMonth(target);
          }}
        />
      </div>
      <div ref={list} className="card scroll-thin p-0 lg:max-h-[72vh] lg:overflow-y-auto" aria-label="Agenda">
        <div className="border-b border-border p-2 text-center">
          <button onClick={onEarlier} className="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary-soft">
            Show earlier days
          </button>
        </div>
        {days.map((d) => {
          const items = [...(byDate.get(d) ?? [])].sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.occurrenceStart.localeCompare(b.occurrenceStart));
          const isToday = d === today;
          return (
            <section key={d} data-day={d} className="scroll-mt-20 border-b border-border last:border-b-0 lg:scroll-mt-0" aria-label={fmtDate(d)}>
              {(d.slice(8) === '01' || d === from) && (
                <p className="bg-surface-2 px-4 py-2 font-display text-sm font-bold">{fmtDate(d, { month: 'long', year: 'numeric' })}</p>
              )}
              <div className={cn('sticky top-[64px] z-10 flex items-center gap-3 bg-surface/95 px-4 py-2 backdrop-blur lg:top-0', isToday && 'bg-primary-soft/95')}>
                <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold', isToday ? 'bg-primary text-on-primary' : 'bg-surface-2')}>{Number(d.slice(8))}</span>
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-sm font-semibold', isToday && 'text-primary')}>{isToday ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : fmtDate(d, { weekday: 'long' })}</span>
                  {!items.length && <span className="block text-xs text-muted">No plans</span>}
                </span>
                <button onClick={() => onAdd(d)} aria-label={`Add event on ${fmtDate(d)}`} className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg text-primary hover:bg-primary-soft">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              {items.length > 0 && (
                <ul className="space-y-1.5 px-4 pb-3">
                  {items.map((o) => (
                    <li key={`${o.id}${o.occurrenceStart}`}>
                      <button onClick={() => onSelectEvent(o)} className="flex w-full cursor-pointer items-center gap-3 rounded-xl bg-surface-2 px-3 py-2 text-left hover:brightness-95">
                        <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: categoryColor(o.category) }} />
                        <span className="stat w-16 shrink-0 text-xs font-semibold text-muted">{o.allDay ? 'All day' : fmtTime(o.occurrenceStart, tz)}</span>
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                          {KIND_EMOJI[o.kind]} {o.title}
                        </span>
                        {!o.allDay && <span className="hidden shrink-0 text-[11px] text-muted sm:inline">until {fmtTime(o.occurrenceEnd, tz)}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
        <div className="p-3 text-center">
          <button onClick={onMore} className="cursor-pointer rounded-lg px-3 py-2 text-sm font-semibold text-primary hover:bg-primary-soft">
            Show more days
          </button>
        </div>
      </div>
    </div>
  );
}

/** The selected day's events as a list, shown under the month grid. */
export function DayAgenda({ date, items, tz, onSelectEvent, onAdd, onOpenDay }: { date: string; items: EventOccurrence[]; tz: string; onSelectEvent: (o: EventOccurrence) => void; onAdd: () => void; onOpenDay: () => void }) {
  const sorted = [...items].sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.occurrenceStart.localeCompare(b.occurrenceStart));
  return (
    <div className="card mt-3 p-4 xl:mt-0">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate font-bold">{fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
        <button onClick={onOpenDay} className="cursor-pointer text-xs font-semibold text-primary">
          Day view
        </button>
        <button onClick={onAdd} className="flex cursor-pointer items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-on-primary" aria-label={`Add event on ${fmtDate(date)}`}>
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
      </div>
      {sorted.length ? (
        <ul className="space-y-1.5">
          {sorted.map((o) => (
            <li key={`${o.id}${o.occurrenceStart}`}>
              <button onClick={() => onSelectEvent(o)} className="flex w-full cursor-pointer items-center gap-3 rounded-xl bg-surface-2 px-3 py-2 text-left hover:brightness-95">
                <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: categoryColor(o.category) }} />
                <span className="stat w-16 shrink-0 text-xs font-semibold text-muted">{o.allDay ? 'All day' : fmtTime(o.occurrenceStart, tz)}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                  {KIND_EMOJI[o.kind]} {o.title}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Nothing planned.</p>
      )}
    </div>
  );
}
