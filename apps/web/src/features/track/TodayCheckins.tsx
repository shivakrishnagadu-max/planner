/**
 * One-tap check-ins for a day: how you slept, how you feel, medicines due, and (only if switched
 * on in Settings) water. No goals, rings or charts.
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, GlassWater, Minus, Pill, Plus, SkipForward } from 'lucide-react';
import { toast } from 'sonner';
import type { DailyCheckin, MedicineDose, WaterDay } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate, useMe } from '@/hooks/useMe';
import { atLocalTime, fmtTime, useTimeZone, useToday } from '@/lib/dates';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { MoodFriend } from './MoodFriend';

export const SLEEP_OPTIONS = [
  { value: 1, emoji: '😴', label: 'Rough' },
  { value: 2, emoji: '🙂', label: 'Okay' },
  { value: 3, emoji: '😄', label: 'Great' },
];
export const MOODS = [
  { value: 1, emoji: '😢', label: 'Rough' },
  { value: 2, emoji: '😕', label: 'Low' },
  { value: 3, emoji: '😐', label: 'Okay' },
  { value: 4, emoji: '🙂', label: 'Good' },
  { value: 5, emoji: '😄', label: 'Great' },
];

export const checkinKey = (date: string) => ['checkins', date] as const;

function TapRow({ label, options, value, onPick, busy, greyUnselected = false }: { label: string; options: { value: number; emoji: string; label: string }[]; value: number | null; onPick: (v: number | null) => void; busy: boolean; greyUnselected?: boolean }) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold">{label}</p>
      <div className="flex gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            aria-label={o.label}
            disabled={busy}
            // Tapping the chosen one again clears it.
            onClick={() => onPick(value === o.value ? null : o.value)}
            className={cn(
              'flex min-w-14 flex-1 cursor-pointer flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 transition hover:scale-105 disabled:opacity-60',
              value === o.value ? 'bg-primary-soft ring-2 ring-primary' : 'bg-surface-2 opacity-80',
            )}
          >
            <span className={cn('text-2xl transition', greyUnselected && value !== null && value !== o.value && 'opacity-50 grayscale')} aria-hidden>
              {o.emoji}
            </span>
            <span className="text-[11px] font-semibold text-muted">{o.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Sleep, mood, today's medicine doses and water. `view` slims it by time of day:
 * morning = everything; day = mood and medicines (sleep only until it's answered);
 * evening = medicines only (mood is in "How was today?", sleep belongs to the morning).
 */
export function TodayCheckins({ date, view, hideMood = false }: { date: string; view?: 'morning' | 'day' | 'evening'; hideMood?: boolean }) {
  const tz = useTimeZone();
  const today = useToday();
  const me = useMe();
  const GLASS_ML = me.data?.preferences.glassMl ?? 250;
  const goalMl = me.data?.preferences.waterGoalMl ?? 2500;
  const invalidate = useInvalidate();
  const trackWater = me.data?.preferences.trackWater ?? false;

  const checkin = useQuery({ queryKey: checkinKey(date), queryFn: () => api.get<DailyCheckin>(`/checkins${qs({ date })}`) });
  const mood = useQuery({ queryKey: qk.mood(date, date), queryFn: () => api.get<{ id: string; mood: number }[]>(`/health/mood${qs({ from: date, to: date })}`) });
  const doses = useQuery({ queryKey: qk.doses(date), queryFn: () => api.get<MedicineDose[]>(`/medicines/doses${qs({ date })}`) });
  const water = useQuery({ queryKey: qk.water(date), queryFn: () => api.get<WaterDay>(`/health/water${qs({ date })}`), enabled: trackWater });

  const onErr = (e: unknown) => toast.error((e as Error).message);
  const setSleep = useMutation({
    mutationFn: (sleep: number | null) => api.put<DailyCheckin>('/checkins', { date, sleep }),
    onSuccess: () => invalidate(['checkins']),
    onError: onErr,
  });
  const setMood = useMutation({
    mutationFn: (m: number | null) => api.put('/health/mood/day', { date, mood: m }),
    onSuccess: () => invalidate(['mood']),
    onError: onErr,
  });
  const logDose = useMutation({
    mutationFn: (v: { medicineId: string; status: 'taken' | 'skipped'; scheduledFor: string }) => api.post(`/medicines/${v.medicineId}/logs`, { status: v.status, scheduledFor: v.scheduledFor }),
    onSuccess: () => invalidate(['medicines']),
    onError: onErr,
  });
  const addGlass = useMutation({
    mutationFn: () => api.post('/health/water', { amountMl: GLASS_ML, ...(date === today ? {} : { loggedAt: atLocalTime(date, '12:00', tz).toISOString() }) }),
    onSuccess: () => invalidate(['water']),
    onError: onErr,
  });
  const removeGlass = useMutation({
    mutationFn: (id: string) => api.del(`/health/water/${id}`),
    onSuccess: () => invalidate(['water']),
    onError: onErr,
  });

  const moodNow = mood.data?.length ? mood.data[mood.data.length - 1]!.mood : null;
  const lastWater = water.data?.logs[water.data.logs.length - 1];

  const showSleep = !view || view === 'morning' || (view === 'day' && !checkin.isLoading && !checkin.data?.sleep);
  const showMood = view !== 'evening' && !hideMood;

  return (
    <div className="space-y-4">
      {showSleep && <TapRow label="How did you sleep?" options={SLEEP_OPTIONS} value={checkin.data?.sleep ?? null} onPick={(v) => setSleep.mutate(v)} busy={setSleep.isPending} />}
      {showMood && (
        <div>
          <TapRow label="How are you feeling?" options={MOODS} value={moodNow} onPick={(v) => setMood.mutate(v)} busy={setMood.isPending} greyUnselected />
          {moodNow !== null && <MoodFriend mood={moodNow} compact />}
        </div>
      )}

      {doses.data && doses.data.length > 0 && (
        <div>
          {view !== 'evening' && (
            <p className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold">
              <Pill className="h-4 w-4" /> Medicines
            </p>
          )}
          <ul className="space-y-1.5">
            {doses.data.map((d) => (
              <li key={`${d.medicineId}-${d.scheduledFor}`} className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{d.name}</span>
                  <span className="block truncate text-xs text-muted">
                    {fmtTime(d.scheduledFor, tz)}
                    {d.dosage && ` · ${d.dosage}`}
                  </span>
                </span>
                {d.status === 'taken' || d.status === 'skipped' ? (
                  <span className={cn('text-xs font-semibold', d.status === 'taken' ? 'text-success' : 'text-muted')}>{d.status === 'taken' ? 'Taken' : 'Skipped'}</span>
                ) : (
                  <>
                    <Button size="sm" variant="soft" aria-label={`Take ${d.name}`} onClick={() => logDose.mutate({ medicineId: d.medicineId, status: 'taken', scheduledFor: d.scheduledFor })}>
                      <Check className="h-3.5 w-3.5" /> Take
                    </Button>
                    <Button size="iconSm" variant="ghost" aria-label={`Skip ${d.name}`} onClick={() => logDose.mutate({ medicineId: d.medicineId, status: 'skipped', scheduledFor: d.scheduledFor })}>
                      <SkipForward className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {trackWater && (
        <div className="flex items-center gap-2">
          <GlassWater className="h-4 w-4 text-primary" />
          <span className="flex-1 text-sm font-semibold">
            Water{' '}
            <span className="font-normal text-muted">
              · {Math.round((water.data?.totalMl ?? 0) / GLASS_ML)} of {Math.max(1, Math.ceil(goalMl / GLASS_ML))} glasses
            </span>
          </span>
          {lastWater && (
            <Button size="iconSm" variant="ghost" aria-label="Remove last glass" disabled={removeGlass.isPending} onClick={() => removeGlass.mutate(lastWater.id)}>
              <Minus className="h-4 w-4" />
            </Button>
          )}
          <Button size="sm" variant="soft" loading={addGlass.isPending} onClick={() => addGlass.mutate()}>
            <Plus className="h-3.5 w-3.5" /> Glass ({GLASS_ML} ml)
          </Button>
        </div>
      )}
    </div>
  );
}
