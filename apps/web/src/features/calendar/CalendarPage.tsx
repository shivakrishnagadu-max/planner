import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { atLocalTime, localDate, localTime } from '@lp/shared';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import { addDays, monthMatrixRange, weekStart, type CalendarEvent, type EventOccurrence } from './calendarMath';
import { api, qs } from '@/lib/api';
import { cn } from '@/lib/cn';
import { qk, useInvalidate } from '@/hooks/useMe';
import { fmtDate, useTimeZone, useToday } from '@/lib/dates';
import { Button, ErrorNote, Input, PageHeader, Select, Skeleton, Tabs } from '@/components/ui';
import { CATEGORIES, addMonths, categoryColor, groupByDate, slotToLocal, useDebounced } from './utils';
import { DayAgenda, MonthView, TimeGridView, YearView, weekDays } from './Views';
import { EventDialog } from './EventDialog';
import { EventDetail } from './EventDetail';
import { WeekSkyline } from './WeekSkyline';

type View = 'day' | 'week' | 'month' | 'year';

function rangeFor(view: View, focus: string): { from: string; to: string } {
  if (view === 'day') return { from: focus, to: focus };
  if (view === 'week') {
    const s = weekStart(focus);
    return { from: s, to: addDays(s, 6) };
  }
  if (view === 'month') return monthMatrixRange(focus);
  const y = focus.slice(0, 4);
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

export default function CalendarPage() {
  const tz = useTimeZone();
  const today = useToday();
  const [params, setParams] = useSearchParams();
  // The plan page always opens on Month.
  const [view, setView] = useState<View>('month');
  const [focus, setFocus] = useState(() => params.get('date') ?? today);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const q = useDebounced(search.trim(), 300);

  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [creating, setCreating] = useState(false);
  const [slot, setSlot] = useState<{ start: string; end: string; allDay?: boolean } | null>(null);
  const [detail, setDetail] = useState<{ event: CalendarEvent; occurrence?: { start: string; end: string } } | null>(null);
  const openNew = (defaults: { start: string; end: string; allDay?: boolean } | null = null) => {
    setSlot(defaults);
    setCreating(true);
  };
  const touch = useRef<{ x: number; y: number } | null>(null);

  // URL-driven actions: ?new=1, ?date=, ?event=
  useEffect(() => {
    const date = params.get('date');
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) setFocus(date);
    if (params.get('new') === '1') {
      setCreating(true);
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
    const eventId = params.get('event');
    if (eventId) {
      api
        .get<CalendarEvent>(`/calendar/events/${eventId}`)
        .then((e) => setDetail({ event: e }))
        .catch(() => undefined);
      const next = new URLSearchParams(params);
      next.delete('event');
      setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const { from, to } = rangeFor(view, focus);
  const events = useQuery({
    queryKey: qk.events(from, to, q, category),
    queryFn: () => api.get<EventOccurrence[]>(`/calendar/events${qs({ from, to, q: q.length >= 2 ? q : undefined, category: category || undefined })}`),
    placeholderData: (prev) => prev,
  });
  const byDate = useMemo(() => groupByDate(events.data ?? [], tz), [events.data, tz]);

  const move = (dir: -1 | 1) => {
    if (view === 'day') setFocus(addDays(focus, dir));
    else if (view === 'week') setFocus(addDays(focus, dir * 7));
    else if (view === 'month') setFocus(addMonths(focus, dir));
    else setFocus(`${Number(focus.slice(0, 4)) + dir}-01-01`);
  };

  const title =
    view === 'day'
      ? fmtDate(focus, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
      : view === 'week'
        ? `${fmtDate(from, { day: 'numeric', month: 'short' })} – ${fmtDate(to, { day: 'numeric', month: 'short', year: 'numeric' })}`
        : view === 'month'
          ? fmtDate(focus, { month: 'long', year: 'numeric' })
          : focus.slice(0, 4);

  // Drag an event to another day in Month: same time of day, same length, new date.
  const queryClient = useQueryClient();
  const invalidate = useInvalidate();
  const shift = (iso: string, days: number) => atLocalTime(addDays(localDate(new Date(iso), tz), days), localTime(new Date(iso), tz), tz).toISOString();
  const save = async (o: EventOccurrence, startAt: string, endAt: string) => {
    const key = qk.events(from, to, q, category);
    queryClient.setQueryData<EventOccurrence[]>(key, (list) =>
      list?.map((x) => (x.id === o.id ? { ...x, startAt, endAt, occurrenceStart: startAt, occurrenceEnd: endAt } : x)),
    );
    try {
      await api.put(`/calendar/events/${o.id}`, { startAt, endAt });
    } finally {
      invalidate(['events'], ['dashboard']);
    }
  };
  const moveEvent = async (o: EventOccurrence, fromDate: string, toDate: string) => {
    if (o.recurring) {
      toast.info('Repeating events can’t be dragged yet. Open the event to change when it repeats.');
      return;
    }
    const days = Math.round((Date.parse(toDate) - Date.parse(fromDate)) / 86_400_000);
    const before = { startAt: o.startAt, endAt: o.endAt };
    try {
      await save(o, shift(o.startAt, days), shift(o.endAt, days));
      toast.success(`Moved “${o.title}” to ${fmtDate(toDate, { weekday: 'short', day: 'numeric', month: 'short' })}`, {
        duration: 8000,
        action: { label: 'Undo', onClick: () => void save(o, before.startAt, before.endAt).catch((e: Error) => toast.error(e.message)) },
      });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const selectEvent = (o: EventOccurrence) => setDetail({ event: o, occurrence: { start: o.occurrenceStart, end: o.occurrenceEnd } });
  // Picking a day selects it in place (month shows its agenda below); the year view zooms to that month.
  const selectDate = (d: string) => {
    setFocus(d);
    if (view === 'year') setView('month');
  };
  const addOn = (d: string) => openNew({ start: `${d}T09:00`, end: `${d}T10:00` });

  // Keyboard: ←/→ move, T today, N new event, D/W/M/Y switch view (not while typing or in a dialog).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable || document.querySelector('[role=dialog]')) return;
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowLeft') move(-1);
      else if (e.key === 'ArrowRight') move(1);
      else if (k === 't') setFocus(today);
      else if (k === 'n') openNew();
      else if (k === 'd') setView('day');
      else if (k === 'w') setView('week');
      else if (k === 'm') setView('month');
      else if (k === 'y') setView('year');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const searching = q.length >= 2;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button onClick={() => openNew()} className="order-last sm:order-none" title="New event (N)">
          <Plus className="h-4 w-4" /> New event
        </Button>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" onClick={() => move(-1)} aria-label="Previous">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" onClick={() => setFocus(today)}>
            Today
          </Button>
          <Button variant="outline" size="icon" onClick={() => move(1)} aria-label="Next">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <h2 className={cn('min-w-0 flex-1 basis-40 truncate text-lg font-bold sm:basis-auto sm:text-xl')} aria-live="polite">
          {title}
        </h2>
        <Tabs<View>
          value={view}
          onChange={setView}
          options={[
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'Week' },
            { value: 'month', label: 'Month' },
            { value: 'year', label: 'Year' },
          ]}
        />
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1 basis-44 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search events…" className="pl-9" aria-label="Search events" />
        </div>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-auto max-w-full shrink-0" aria-label="Filter by category">
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c[0]!.toUpperCase() + c.slice(1)}
            </option>
          ))}
        </Select>
        <div className="hidden flex-wrap items-center gap-3 lg:flex">
          {CATEGORIES.map((c) => (
            <span key={c} className="flex items-center gap-1.5 text-xs capitalize text-muted">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: categoryColor(c) }} /> {c}
            </span>
          ))}
        </div>
      </div>

      <ErrorNote error={events.error} />
      {searching && events.data && (
        <p className="mb-3 text-sm text-muted">
          {events.data.length} match{events.data.length === 1 ? '' : 'es'} for “{q}” in this {view}.
        </p>
      )}

      {view === 'month' && !searching && (
        <WeekSkyline
          focus={focus}
          today={today}
          tz={tz}
          onShift={(n) => setFocus(addDays(focus, n))}
          onOpenDay={(d) => {
            setFocus(d);
            setView('day');
          }}
        />
      )}

      {/* Swipe left/right to move to the next/previous day, week, month or year. */}
      <div
        onTouchStart={(e) => {
          const t = e.touches[0];
          touch.current = t ? { x: t.clientX, y: t.clientY } : null;
        }}
        onTouchEnd={(e) => {
          const s = touch.current;
          const t = e.changedTouches[0];
          touch.current = null;
          if (!s || !t) return;
          const dx = t.clientX - s.x;
          const dy = t.clientY - s.y;
          if (Math.abs(dx) > 70 && Math.abs(dy) < 40) move(dx < 0 ? 1 : -1);
        }}
      >
        {events.isLoading ? (
          <Skeleton className="h-[60vh] w-full" />
        ) : view === 'month' ? (
          // Side by side on wide screens, so picking a day shows its plan without scrolling.
          <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
            <MonthView byDate={byDate} today={today} focus={focus} tz={tz} onSelectEvent={selectEvent} onSelectDate={selectDate} onAdd={addOn} onMove={moveEvent} />
            <div className="xl:sticky xl:top-20">
              <DayAgenda date={focus} items={byDate.get(focus) ?? []} tz={tz} onSelectEvent={selectEvent} onAdd={() => addOn(focus)} onOpenDay={() => setView('day')} />
            </div>
          </div>
        ) : view === 'week' || view === 'day' ? (
          <TimeGridView
            days={view === 'week' ? weekDays(from) : [focus]}
            byDate={byDate}
            today={today}
            tz={tz}
            onSelectEvent={selectEvent}
            onSelectDate={(d) => {
              setFocus(d);
              setView('day');
            }}
            onCreate={(d, a, b) => openNew({ start: slotToLocal(d, a), end: slotToLocal(d, b) })}
          />
        ) : (
          <YearView byDate={byDate} today={today} focus={focus} onSelectDate={selectDate} />
        )}
      </div>

      {view === 'month' && !events.isLoading && !searching && (
        <p className="mt-3 hidden text-center text-xs text-muted sm:block">Drag an event onto another day to move it (on touch, press and hold first). Double-click a day to add one.</p>
      )}
      {(view === 'day' || view === 'week') && !events.isLoading && (
        <p className="mt-3 text-center text-xs text-muted">
          {view === 'day' && (byDate.get(focus) ?? []).length === 0 ? 'Nothing planned for this day. ' : ''}
          Tap a time to add an event{window.matchMedia?.('(pointer: fine)').matches ? ', or drag to pick a range' : ''}. Swipe or use ← → to move.
        </p>
      )}

      <EventDialog
        open={creating || Boolean(editing)}
        event={editing}
        defaults={editing ? null : slot}
        defaultDate={focus}
        onClose={() => {
          setCreating(false);
          setEditing(null);
          setSlot(null);
        }}
      />
      <EventDetail
        event={detail?.event ?? null}
        occurrence={detail?.occurrence}
        onClose={() => setDetail(null)}
        onEdit={(e) => {
          setDetail(null);
          // Edit the series using its base definition (not the occurrence instance).
          api
            .get<CalendarEvent>(`/calendar/events/${e.id}`)
            .then(setEditing)
            .catch(() => setEditing(e));
        }}
      />
    </div>
  );
}
