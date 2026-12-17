import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import { addDays, monthMatrixRange, weekStart, type CalendarEvent, type EventOccurrence } from './calendarMath';
import { api, qs } from '@/lib/api';
import { qk } from '@/hooks/useMe';
import { fmtDate, useTimeZone, useToday } from '@/lib/dates';
import { Button, ErrorNote, Input, PageHeader, Select, Skeleton, Tabs } from '@/components/ui';
import { CATEGORIES, addMonths, categoryColor, groupByDate, useDebounced } from './utils';
import { MonthView, TimeGridView, YearView, weekDays } from './Views';
import { EventDialog } from './EventDialog';
import { EventDetail } from './EventDetail';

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
  const [view, setView] = useState<View>('month');
  const [focus, setFocus] = useState(() => params.get('date') ?? today);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const q = useDebounced(search.trim(), 300);

  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<{ event: CalendarEvent; occurrence?: { start: string; end: string } } | null>(null);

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
      ? fmtDate(focus)
      : view === 'week'
        ? `${fmtDate(from, { day: 'numeric', month: 'short' })} – ${fmtDate(to, { day: 'numeric', month: 'short', year: 'numeric' })}`
        : view === 'month'
          ? fmtDate(focus, { month: 'long', year: 'numeric' })
          : focus.slice(0, 4);

  const selectEvent = (o: EventOccurrence) => setDetail({ event: o, occurrence: { start: o.occurrenceStart, end: o.occurrenceEnd } });
  const selectDate = (d: string) => {
    setFocus(d);
    if (view === 'month' || view === 'year') setView('day');
  };

  const searching = q.length >= 2;

  return (
    <div>
      <PageHeader
        title="Calendar"
        subtitle="Your days, events and special moments"
        icon={<CalendarDays className="h-6 w-6" />}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> New event
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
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
        <h2 className="min-w-0 flex-1 truncate text-lg font-bold sm:text-xl" aria-live="polite">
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
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search events…" className="pl-9" aria-label="Search events" />
        </div>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-auto" aria-label="Filter by category">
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

      {events.isLoading ? (
        <Skeleton className="h-[60vh] w-full" />
      ) : view === 'month' ? (
        <MonthView byDate={byDate} today={today} focus={focus} tz={tz} onSelectEvent={selectEvent} onSelectDate={selectDate} />
      ) : view === 'week' ? (
        <TimeGridView days={weekDays(from)} byDate={byDate} today={today} tz={tz} onSelectEvent={selectEvent} onSelectDate={selectDate} />
      ) : view === 'day' ? (
        <TimeGridView days={[focus]} byDate={byDate} today={today} tz={tz} onSelectEvent={selectEvent} onSelectDate={selectDate} />
      ) : (
        <YearView byDate={byDate} today={today} focus={focus} onSelectDate={selectDate} />
      )}

      {view === 'day' && !events.isLoading && (byDate.get(focus) ?? []).length === 0 && (
        <p className="mt-4 text-center text-sm text-muted">
          Nothing planned for this day.{' '}
          <button className="cursor-pointer font-semibold text-primary underline-offset-2 hover:underline" onClick={() => setCreating(true)}>
            Add an event
          </button>
        </p>
      )}

      <EventDialog
        open={creating || Boolean(editing)}
        event={editing}
        defaultDate={focus}
        onClose={() => {
          setCreating(false);
          setEditing(null);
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
