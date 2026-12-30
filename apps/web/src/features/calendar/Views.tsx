import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus } from 'lucide-react';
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

function Chip({ o, tz, onClick, onPointerDown, faded }: { o: EventOccurrence; tz: string; onClick: () => void; onPointerDown?: (e: React.PointerEvent) => void; faded?: boolean }) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onPointerDown={onPointerDown}
      onContextMenu={onPointerDown ? (e) => e.preventDefault() : undefined}
      className={cn(
        'flex w-full min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-left text-[11px] font-semibold leading-tight text-white hover:brightness-110',
        onPointerDown ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
        faded && 'opacity-40',
      )}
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

/** The month cell (`data-date`) under a screen point, if any. */
const cellAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest('[data-date]') as HTMLElement | null)?.dataset.date ?? null;

/**
 * Drag an event chip to another day. Mouse: press and move. Touch: press and hold, then move
 * (a quick swipe still scrolls). Esc cancels.
 */
function useChipDrag(onMove?: (o: EventOccurrence, from: string, to: string) => void) {
  const [drag, setDrag] = useState<{ o: EventOccurrence; from: string; over: string | null; x: number; y: number } | null>(null);
  const begin = (e: React.PointerEvent, o: EventOccurrence, from: string) => {
    if (!onMove || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const touch = e.pointerType !== 'mouse';
    const sx = e.clientX;
    const sy = e.clientY;
    let active = false;
    const start = (x: number, y: number) => {
      active = true;
      setDrag({ o, from, over: cellAt(x, y), x, y });
    };
    const timer = touch ? window.setTimeout(() => start(sx, sy), 350) : undefined;
    const onPointerMove = (ev: PointerEvent) => {
      if (!active) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
        if (touch) return cleanup(); // moved before the hold: it's a scroll
        start(ev.clientX, ev.clientY);
      }
      setDrag((d) => d && { ...d, over: cellAt(ev.clientX, ev.clientY), x: ev.clientX, y: ev.clientY });
    };
    const onTouchMove = (ev: TouchEvent) => {
      if (active) ev.preventDefault();
    };
    const onUp = (ev: PointerEvent) => {
      const to = active ? cellAt(ev.clientX, ev.clientY) : null;
      if (active) {
        // Swallow the click that follows a drop, so it doesn't open the event or pick the day.
        const stop = (c: MouseEvent) => {
          c.stopPropagation();
          c.preventDefault();
        };
        window.addEventListener('click', stop, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
      }
      cleanup();
      if (to && to !== from) onMove(o, from, to);
    };
    const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && cleanup();
    function cleanup() {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', onKey);
      setDrag(null);
    }
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('keydown', onKey);
  };
  return { drag, begin };
}

export function MonthView({
  byDate,
  today,
  focus,
  tz,
  onSelectEvent,
  onSelectDate,
  onAdd,
  onMove,
}: ViewProps & { onAdd?: (d: string) => void; onMove?: (o: EventOccurrence, from: string, to: string) => void }) {
  const [y, m] = focus.split('-').map(Number);
  const days = monthMatrix(y!, m!);
  const month = focus.slice(0, 7);
  const { drag, begin } = useChipDrag(onMove);
  const sameEvent = (o: EventOccurrence) => drag && drag.o.id === o.id && drag.o.occurrenceStart === o.occurrenceStart;
  return (
    <div className={cn('card overflow-hidden p-0', drag && 'cursor-grabbing select-none')}>
      {drag && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-50 max-w-44 -translate-x-1/2 -translate-y-1/2 truncate rounded-md px-2 py-1 text-xs font-semibold text-white shadow-lg"
          style={{ left: drag.x, top: drag.y, background: categoryColor(drag.o.category) }}
        >
          {drag.o.title}
          {drag.over && drag.over !== drag.from && <span className="opacity-90"> → {fmtDate(drag.over, { day: 'numeric', month: 'short' })}</span>}
        </div>
      )}
      <div className="grid grid-cols-[repeat(7,minmax(0,1fr))] border-b border-border bg-surface-2 text-center text-xs font-semibold text-muted">
        {WEEKDAYS.map((d) => (
          <div key={d} className="min-w-0 truncate px-0.5 py-2">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-[repeat(7,minmax(0,1fr))]">
        {days.map((d) => {
          const items = byDate.get(d) ?? [];
          const photos = items.flatMap((o) => o.photos).filter((p, i, a) => a.findIndex((x) => x.id === p.id) === i);
          const inMonth = d.startsWith(month);
          return (
            <div
              key={d}
              data-date={d}
              role="button"
              tabIndex={0}
              onClick={() => onSelectDate(d)}
              onDoubleClick={() => onAdd?.(d)}
              onKeyDown={(e) => e.key === 'Enter' && onSelectDate(d)}
              aria-label={`${fmtDate(d)}, ${items.length} events`}
              aria-pressed={d === focus}
              className={cn(
                'relative min-w-0 min-h-16 cursor-pointer select-none border-b border-r border-border p-1 transition hover:bg-surface-2 sm:min-h-28 sm:p-1.5',
                !inMonth && 'opacity-45',
                d === focus && 'bg-primary-soft ring-2 ring-inset ring-primary',
                drag && drag.over === d && drag.over !== drag.from && 'bg-primary-soft outline-2 -outline-offset-4 outline-dashed outline-primary',
              )}
            >
              <div className="mb-1 flex items-center justify-between">
                <span className={cn('stat grid h-6 w-6 place-items-center rounded-full text-xs font-bold', d === today && 'bg-primary text-on-primary')}>{Number(d.slice(8))}</span>
                {photos[0] && <img src={photos[0].thumbUrl} alt={photos[0].caption ?? 'Memory'} className="h-6 w-6 rounded-md object-cover ring-2 ring-surface sm:h-8 sm:w-8" loading="lazy" />}
              </div>
              <div className="hidden flex-col gap-0.5 sm:flex">
                {items.slice(0, 3).map((o) => (
                  <Chip key={`${o.id}${o.occurrenceStart}`} o={o} tz={tz} onClick={() => onSelectEvent(o)} onPointerDown={onMove ? (e) => begin(e, o, d) : undefined} faded={Boolean(sameEvent(o))} />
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
