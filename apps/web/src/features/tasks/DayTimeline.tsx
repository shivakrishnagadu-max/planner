import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, X } from 'lucide-react';
import { toast } from 'sonner';
import { localDate, localTime, type EventOccurrence, type Task } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate, useMe } from '@/hooks/useMe';
import { atLocalTime, fmtTime, useTimeZone } from '@/lib/dates';
import { Badge, Button, Card, CardHeader, Input, PRIORITY_TONE, Skeleton } from '@/components/ui';
import { categoryColor, layoutDay, minutesOf, clipToDay } from '../calendar/utils';

const HOUR_PX = 56;

/** Hourly plan for one day: calendar events + scheduled tasks; unscheduled tasks can be slotted in. */
export function DayTimeline({ date, pending }: { date: string; pending: Task[] }) {
  const tz = useTimeZone();
  const me = useMe();
  const invalidate = useInvalidate();
  const dayStart = me.data?.preferences.dayStart ?? '07:00';
  const dayEnd = me.data?.preferences.dayEnd ?? '22:00';
  const startMin = Math.floor(minutesOf(dayStart) / 60) * 60;
  const endMin = Math.ceil(minutesOf(dayEnd) / 60) * 60;
  const [times, setTimes] = useState<Record<string, string>>({});

  const events = useQuery({
    queryKey: qk.events(date, date),
    queryFn: () => api.get<EventOccurrence[]>(`/calendar/events${qs({ from: date, to: date })}`),
  });
  const dayTasks = useQuery({
    queryKey: qk.tasks({ date, status: 'all', scope: 'timeline' }),
    queryFn: () => api.get<Task[]>(`/tasks${qs({ date, status: 'all', pageSize: 200 })}`),
  });

  const scheduled = (dayTasks.data ?? []).filter((t) => t.scheduledStart && localDate(new Date(t.scheduledStart), tz) === date);
  const unscheduled = pending.filter((t) => !t.scheduledStart || localDate(new Date(t.scheduledStart), tz) !== date).slice(0, 12);

  type Block = { kind: 'event'; e: EventOccurrence } | { kind: 'task'; t: Task };
  const blocks = [
    ...(events.data ?? []).filter((e) => !e.allDay).map((e) => ({ item: { kind: 'event', e } as Block, ...clipToDay(e, date, tz) })),
    ...scheduled.map((t) => {
      const s = minutesOf(localTime(new Date(t.scheduledStart!), tz));
      return { item: { kind: 'task', t } as Block, startMin: s, endMin: s + (t.estimateMinutes ?? 30) };
    }),
  ].filter((b) => b.endMin > startMin && b.startMin < endMin);
  const placed = layoutDay(blocks);

  const schedule = async (t: Task, hhmm: string | null) => {
    try {
      await api.put(`/tasks/${t.id}`, { scheduledStart: hhmm ? atLocalTime(date, hhmm, tz).toISOString() : null });
      invalidate(['tasks']);
      toast.success(hhmm ? `Scheduled “${t.title}” at ${hhmm}` : 'Removed from the timeline');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const allDay = (events.data ?? []).filter((e) => e.allDay);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <Card className="p-0">
        <div className="border-b border-border p-4">
          <CardHeader title="Hourly timeline" icon={<CalendarClock className="h-4 w-4" />} subtitle={`${dayStart} – ${dayEnd}`} />
          {allDay.length > 0 && (
            <div className="-mt-2 flex flex-wrap gap-1.5">
              {allDay.map((e) => (
                <span key={e.id + e.occurrenceStart} className="rounded-md px-2 py-0.5 text-xs font-semibold text-white" style={{ background: categoryColor(e.category) }}>
                  {e.title}
                </span>
              ))}
            </div>
          )}
        </div>
        {events.isLoading || dayTasks.isLoading ? (
          <Skeleton className="m-4 h-80" />
        ) : (
          <div className="scroll-thin max-h-[560px] overflow-y-auto p-3">
            <div className="relative ml-12" style={{ height: ((endMin - startMin) / 60) * HOUR_PX }}>
              {Array.from({ length: (endMin - startMin) / 60 + 1 }, (_, i) => (
                <div key={i} className="absolute inset-x-0 border-t border-border/60" style={{ top: i * HOUR_PX }}>
                  <span className="stat absolute -left-12 -translate-y-1/2 text-[11px] text-muted">{String(startMin / 60 + i).padStart(2, '0')}:00</span>
                </div>
              ))}
              {placed.map((p) => {
                const top = ((Math.max(p.top, startMin) - startMin) / 60) * HOUR_PX;
                const height = Math.max(22, ((Math.min(p.top + p.height, endMin) - Math.max(p.top, startMin)) / 60) * HOUR_PX - 2);
                const style = { top, height, left: `${(p.lane / p.lanes) * 100}%`, width: `calc(${100 / p.lanes}% - 4px)` };
                if (p.item.kind === 'event') {
                  const e = p.item.e;
                  return (
                    <div key={`e${e.id}${e.occurrenceStart}`} className="absolute overflow-hidden rounded-lg px-2 py-1 text-xs font-semibold text-white" style={{ ...style, background: categoryColor(e.category) }}>
                      <p className="truncate">{e.title}</p>
                      <p className="truncate opacity-90">
                        {fmtTime(e.occurrenceStart, tz)} – {fmtTime(e.occurrenceEnd, tz)}
                      </p>
                    </div>
                  );
                }
                const t = p.item.t;
                return (
                  <div
                    key={`t${t.id}`}
                    className="absolute flex items-start justify-between gap-1 overflow-hidden rounded-lg border-2 border-dashed border-primary bg-primary-soft px-2 py-1 text-xs"
                    style={style}
                  >
                    <div className="min-w-0">
                      <p className={`truncate font-semibold ${t.status === 'completed' ? 'line-through opacity-60' : 'text-primary'}`}>{t.title}</p>
                      <p className="truncate text-muted">
                        {fmtTime(t.scheduledStart!, tz)} · {t.estimateMinutes ?? 30} min
                      </p>
                    </div>
                    <button onClick={() => schedule(t, null)} className="shrink-0 cursor-pointer rounded p-0.5 text-muted hover:text-danger" aria-label={`Unschedule ${t.title}`}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Schedule a task" subtitle="Pick a start time to place it on the timeline" />
        {unscheduled.length === 0 ? (
          <p className="text-sm text-muted">All pending tasks are scheduled. 🎉</p>
        ) : (
          <ul className="space-y-3">
            {unscheduled.map((t) => (
              <li key={t.id} className="rounded-xl border border-border p-2.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-semibold">{t.title}</p>
                  <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge>
                </div>
                <div className="flex gap-2">
                  <Input
                    type="time"
                    aria-label={`Start time for ${t.title}`}
                    value={times[t.id] ?? ''}
                    onChange={(e) => setTimes((s) => ({ ...s, [t.id]: e.target.value }))}
                    className="h-8"
                  />
                  <Button size="sm" variant="soft" disabled={!times[t.id]} onClick={() => schedule(t, times[t.id]!)}>
                    Add
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
