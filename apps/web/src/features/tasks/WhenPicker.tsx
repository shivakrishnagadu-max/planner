import { useEffect, useState } from 'react';
import { CalendarDays, Clock } from 'lucide-react';
import { addDays, atLocalTime, fmtDate, localDate, localTime, useTimeZone, useToday } from '@/lib/dates';
import { useMe } from '@/hooks/useMe';
import { cn } from '@/lib/cn';

type Day = 'none' | 'today' | 'tomorrow' | 'pick';
const TIMES = [
  { label: 'Morning', hhmm: '09:00' },
  { label: 'Afternoon', hhmm: '14:00' },
  { label: 'Evening', hhmm: '18:00' },
];

/** "Today", "Tomorrow, 9:00 AM", "Fri 26 Dec" — any-time tasks (due at day end) show no clock time. */
export function fmtDue(iso: string, tz: string, today: string, dayEnd: string): string {
  const d = new Date(iso);
  const date = localDate(d, tz);
  const t = localTime(d, tz);
  const day = date === today ? 'Today' : date === addDays(today, 1) ? 'Tomorrow' : date === addDays(today, -1) ? 'Yesterday' : fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' });
  if (t === dayEnd || t === '23:59') return day;
  return `${day}, ${new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: tz }).format(d)}`;
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-sm font-semibold transition',
        on ? 'border-primary bg-primary text-on-primary' : 'border-border bg-surface hover:border-primary',
      )}
    >
      {children}
    </button>
  );
}

/**
 * Due date as taps: No date · Today · Tomorrow · Pick a date, then an optional time
 * (Any time · Morning · Afternoon · Evening · Pick a time). "Any time" is stored as the end of
 * your day, so the task is due that day without a clock time.
 */
export function WhenPicker({ value, onChange, onTimedChange }: { value: string | null; onChange: (iso: string | null) => void; onTimedChange?: (timed: boolean) => void }) {
  const tz = useTimeZone();
  const today = useToday();
  const dayEnd = useMe().data?.preferences.dayEnd ?? '22:00';
  const tomorrow = addDays(today, 1);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [picking, setPicking] = useState<'date' | 'time' | null>(null);

  // Read the starting value once (and whenever the dialog loads another task).
  useEffect(() => {
    if (!value) {
      setDate(null);
      setTime(null);
    } else {
      const d = new Date(value);
      const t = localTime(d, tz);
      setDate(localDate(d, tz));
      setTime(t === dayEnd || t === '23:59' ? null : t);
    }
    setPicking(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value === null ? 'none' : value.slice(0, 16)]);

  const emit = (d: string | null, t: string | null) => {
    setDate(d);
    setTime(t);
    onTimedChange?.(Boolean(d && t));
    if (!d) return onChange(null);
    let at = atLocalTime(d, t ?? dayEnd, tz);
    if (!t && at.getTime() <= Date.now() && d === today) at = atLocalTime(d, '23:59', tz);
    onChange(at.toISOString());
  };

  const day: Day = !date ? 'none' : date === today ? 'today' : date === tomorrow ? 'tomorrow' : 'pick';
  const timePreset = TIMES.find((x) => x.hhmm === time);

  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1.5 text-sm font-semibold">When</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Day">
          <Chip on={day === 'none'} onClick={() => emit(null, null)}>
            No date
          </Chip>
          <Chip on={day === 'today'} onClick={() => emit(today, time)}>
            Today
          </Chip>
          <Chip on={day === 'tomorrow'} onClick={() => emit(tomorrow, time)}>
            Tomorrow
          </Chip>
          <Chip on={day === 'pick' || picking === 'date'} onClick={() => setPicking(picking === 'date' ? null : 'date')}>
            <CalendarDays className="h-3.5 w-3.5" /> {day === 'pick' && date ? fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Pick a date'}
          </Chip>
        </div>
        {picking === 'date' && (
          <input
            type="date"
            aria-label="Pick a date"
            autoFocus
            min={today}
            value={date ?? ''}
            onChange={(e) => {
              if (e.target.value) {
                emit(e.target.value, time);
                setPicking(null);
              }
            }}
            className="mt-2 h-10 rounded-xl border border-border bg-surface-2 px-3 text-sm outline-none focus:border-primary"
          />
        )}
      </div>

      {date && (
        <div>
          <p className="mb-1.5 text-sm font-semibold">Time</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Time">
            <Chip on={!time} onClick={() => emit(date, null)}>
              Any time
            </Chip>
            {TIMES.map((x) => (
              <Chip key={x.hhmm} on={time === x.hhmm} onClick={() => emit(date, x.hhmm)}>
                {x.label}
              </Chip>
            ))}
            <Chip on={Boolean(time && !timePreset) || picking === 'time'} onClick={() => setPicking(picking === 'time' ? null : 'time')}>
              <Clock className="h-3.5 w-3.5" />{' '}
              {time && !timePreset
                ? new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(`2000-01-01T${time}:00Z`))
                : 'Pick a time'}
            </Chip>
          </div>
          {picking === 'time' && (
            <input
              type="time"
              aria-label="Pick a time"
              autoFocus
              value={time ?? ''}
              onChange={(e) => e.target.value && emit(date, e.target.value)}
              onBlur={() => setPicking(null)}
              className="mt-2 h-10 rounded-xl border border-border bg-surface-2 px-3 text-sm outline-none focus:border-primary"
            />
          )}
        </div>
      )}
    </div>
  );
}
