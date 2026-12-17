import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Smile, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { addDays, fmtDate, fmtDateTime, localDate, useTimeZone, useToday } from '@/lib/dates';
import { Button, Card, CardHeader, EmptyState, Input, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { BarChart } from './charts';

interface MoodEntry {
  id: string;
  mood: number;
  note: string | null;
  loggedAt: string;
}

export const MOODS = [
  { value: 1, emoji: '😢', label: 'Rough', color: 'var(--c5)' },
  { value: 2, emoji: '😕', label: 'Low', color: 'var(--c3)' },
  { value: 3, emoji: '😐', label: 'Okay', color: 'var(--c6)' },
  { value: 4, emoji: '🙂', label: 'Good', color: 'var(--c1)' },
  { value: 5, emoji: '😄', label: 'Great', color: 'var(--c4)' },
];

export function MoodTab() {
  const tz = useTimeZone();
  const today = useToday();
  const invalidate = useInvalidate();
  const [mood, setMood] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const from = addDays(today, -13);
  const list = useQuery({ queryKey: qk.mood(from, today), queryFn: () => api.get<MoodEntry[]>(`/health/mood${qs({ from, to: today })}`) });

  const save = useMutation({
    mutationFn: () => api.post('/health/mood', { mood, note: note.trim() || null }),
    onSuccess: () => {
      invalidate(['mood']);
      setMood(null);
      setNote('');
      toast.success('Mood saved — thanks for checking in 💛');
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const del = useMutation({
    mutationFn: (id: string) => api.del(`/health/mood/${id}`),
    onSuccess: () => invalidate(['mood']),
    onError: (e) => toast.error((e as Error).message),
  });

  const byDay = new Map<string, number[]>();
  for (const m of list.data ?? []) {
    const d = localDate(new Date(m.loggedAt), tz);
    byDay.set(d, [...(byDay.get(d) ?? []), m.mood]);
  }
  const bars = Array.from({ length: 14 }, (_, i) => {
    const date = addDays(from, i);
    const vals = byDay.get(date);
    const avg = vals ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    const m = MOODS[Math.round(avg) - 1];
    return {
      key: date,
      label: fmtDate(date, { day: 'numeric' }),
      value: avg,
      color: m?.color,
      title: vals ? `${fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}: ${m?.label} (${avg.toFixed(1)}/5)` : `${fmtDate(date)}: no check-in`,
    };
  });

  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <Card className="lg:col-span-2">
        <CardHeader title="How are you feeling?" icon={<Smile className="h-5 w-5" />} />
        <div className="flex justify-between gap-1" role="radiogroup" aria-label="Mood">
          {MOODS.map((m) => (
            <button
              key={m.value}
              role="radio"
              aria-checked={mood === m.value}
              aria-label={m.label}
              onClick={() => setMood(m.value)}
              className={cn('flex cursor-pointer flex-col items-center gap-1 rounded-2xl p-2 transition hover:scale-110', mood === m.value ? 'bg-primary-soft ring-2 ring-primary' : 'opacity-80')}
            >
              <span className="text-3xl sm:text-4xl">{m.emoji}</span>
              <span className="text-[11px] font-semibold text-muted">{m.label}</span>
            </button>
          ))}
        </div>
        <Input className="mt-4" maxLength={500} placeholder="Add a note (optional)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Mood note" />
        <Button className="mt-3 w-full" disabled={!mood} loading={save.isPending} onClick={() => save.mutate()}>
          Save check-in
        </Button>
      </Card>

      <Card className="lg:col-span-3">
        <CardHeader title="Last 14 days" subtitle="Daily average mood" />
        {list.isLoading ? <Skeleton className="h-40" /> : <BarChart bars={bars} ariaLabel="Average mood per day over the last 14 days" height={140} />}
      </Card>

      <Card className="lg:col-span-5">
        <CardHeader title="Check-ins" />
        {list.data?.length === 0 ? (
          <EmptyState icon={<Smile className="h-6 w-6" />} title="No check-ins yet" text="A quick mood check-in each day helps you notice patterns." />
        ) : (
          <ul className="divide-y divide-border">
            {list.data
              ?.slice()
              .reverse()
              .map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-2.5">
                  <span className="text-2xl" aria-hidden>
                    {MOODS[m.mood - 1]?.emoji}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{MOODS[m.mood - 1]?.label}</p>
                    <p className="truncate text-xs text-muted">
                      {fmtDateTime(m.loggedAt, tz)}
                      {m.note ? ` · ${m.note}` : ''}
                    </p>
                  </div>
                  <Button variant="ghost" size="iconSm" aria-label="Delete check-in" onClick={() => del.mutate(m.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
