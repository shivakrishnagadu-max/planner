/**
 * "How are you feeling?" — five taps, and a little mochi friend below reacts to your mood:
 * bouncing with sparkles when it's great, swaying when good, breathing when okay, drooping
 * under a small cloud when low, and sitting in the rain when it's rough.
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { useToday } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { MOODS } from './TodayCheckins';
import { MoodFriend } from './MoodFriend';

export function MoodCard({ date }: { date: string }) {
  const today = useToday();
  const invalidate = useInvalidate();
  const mood = useQuery({ queryKey: qk.mood(date, date), queryFn: () => api.get<{ id: string; mood: number }[]>(`/health/mood${qs({ from: date, to: date })}`) });
  const set = useMutation({
    mutationFn: (m: number | null) => api.put('/health/mood/day', { date, mood: m }),
    onSuccess: () => invalidate(['mood']),
    onError: (e) => toast.error((e as Error).message),
  });
  const current = set.isPending && set.variables !== undefined ? set.variables : mood.data?.length ? mood.data[mood.data.length - 1]!.mood : null;

  return (
    <div className="card flex h-full flex-col p-5">
      <h3 className="font-display text-xl font-bold">{date === today ? 'How are you feeling?' : 'How did you feel?'}</h3>
      {/* (kept short so it sits at the front of the ritual cards) */}
      <p className="text-sm text-muted">Tap one — tap again to clear.</p>
      <div className="mt-3 grid grid-cols-5 gap-1" role="radiogroup" aria-label="Mood">
        {MOODS.map((m) => (
          <motion.button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={current === m.value}
            aria-label={m.label}
            whileTap={{ scale: 0.85 }}
            onClick={() => set.mutate(current === m.value ? null : m.value)}
            className={cn('flex min-w-0 cursor-pointer flex-col items-center gap-0.5 rounded-2xl py-2 transition', current === m.value ? 'bg-primary-soft ring-2 ring-primary' : 'bg-surface-2 hover:scale-105')}
          >
            <span className={cn('text-2xl transition sm:text-[1.7rem]', current !== null && current !== m.value && 'opacity-50 grayscale')} aria-hidden>
              {m.emoji}
            </span>
            <span className="truncate text-[10px] font-semibold text-muted">{m.label}</span>
          </motion.button>
        ))}
      </div>
      {current ? (
        <div className="flex flex-1 flex-col justify-end">
          <MoodFriend mood={current} />
        </div>
      ) : (
        <p className="py-12 text-center text-sm text-muted">Pick a face and your little friend will show up here.</p>
      )}
    </div>
  );
}
