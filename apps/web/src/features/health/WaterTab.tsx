import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Droplets, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { WaterDay } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate, useUpdatePreferences } from '@/hooks/useMe';
import { addDays, fmtDate, fmtTime, useTimeZone, useToday } from '@/lib/dates';
import { Button, Card, CardHeader, EmptyState, ErrorNote, Field, Input, Modal, Skeleton, Tabs } from '@/components/ui';
import { BarChart } from './charts';

interface WaterHistory {
  goalMl: number;
  days: { date: string; totalMl: number }[];
}

function WaterGlass({ pct }: { pct: number }) {
  const fill = Math.max(0, Math.min(1, pct));
  return (
    <div className="relative h-44 w-32 overflow-hidden rounded-b-[2.5rem] rounded-t-xl border-4 border-c1/60 bg-surface-2" role="img" aria-label={`${Math.round(pct * 100)}% of daily water goal`}>
      <motion.div className="absolute inset-x-0 bottom-0" style={{ background: 'linear-gradient(180deg, var(--c1), var(--c6))' }} initial={{ height: 0 }} animate={{ height: `${fill * 100}%` }} transition={{ type: 'spring', damping: 18, stiffness: 80 }}>
        <motion.svg viewBox="0 0 120 12" preserveAspectRatio="none" className="absolute -top-2.5 left-0 h-3 w-[200%]" animate={{ x: ['0%', '-50%'] }} transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}>
          <path d="M0 6 Q15 0 30 6 T60 6 T90 6 T120 6 V12 H0 Z" fill="var(--c1)" />
        </motion.svg>
      </motion.div>
      <div className="absolute inset-0 grid place-items-center">
        <span className="stat text-2xl font-bold text-text drop-shadow">{Math.round(pct * 100)}%</span>
      </div>
    </div>
  );
}

export function WaterTab() {
  const tz = useTimeZone();
  const today = useToday();
  const invalidate = useInvalidate();
  const updatePrefs = useUpdatePreferences();
  const [range, setRange] = useState<'14' | '30'>('14');
  const [custom, setCustom] = useState('');
  const [goalOpen, setGoalOpen] = useState(false);
  const [goalInput, setGoalInput] = useState('');

  const day = useQuery({ queryKey: qk.water(today), queryFn: () => api.get<WaterDay>(`/health/water${qs({ date: today })}`) });
  const from = addDays(today, -(Number(range) - 1));
  const history = useQuery({ queryKey: qk.waterHistory(from, today), queryFn: () => api.get<WaterHistory>(`/health/water${qs({ from, to: today })}`) });

  const add = useMutation({
    mutationFn: (amountMl: number) => api.post('/health/water', { amountMl }),
    onSuccess: (_d, amount) => {
      invalidate(['water']);
      toast.success(`+${amount} ml logged 💧`);
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const del = useMutation({
    mutationFn: (id: string) => api.del(`/health/water/${id}`),
    onSuccess: () => {
      invalidate(['water']);
      toast.success('Removed');
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const goal = day.data?.goalMl ?? 2500;
  const total = day.data?.totalMl ?? 0;
  const byDate = new Map((history.data?.days ?? []).map((d) => [d.date, d.totalMl]));
  const bars = Array.from({ length: Number(range) }, (_, i) => {
    const date = addDays(from, i);
    const v = byDate.get(date) ?? 0;
    return {
      key: date,
      label: fmtDate(date, { day: 'numeric' }),
      value: v,
      color: v >= (history.data?.goalMl ?? goal) ? 'var(--c4)' : 'var(--c1)',
      title: `${fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}: ${v} ml`,
    };
  });
  const daysMet = bars.filter((b) => b.value >= goal).length;

  const submitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Math.round(Number(custom));
    if (!n || n < 10 || n > 5000) return toast.error('Enter between 10 and 5000 ml');
    add.mutate(n, { onSuccess: () => setCustom('') });
  };

  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <Card className="lg:col-span-2">
        <CardHeader
          title="Today's water"
          subtitle={fmtDate(today)}
          icon={<Droplets className="h-5 w-5" />}
          action={
            <Button size="sm" variant="ghost" onClick={() => { setGoalInput(String(goal)); setGoalOpen(true); }} aria-label="Edit daily goal">
              <Pencil className="h-3.5 w-3.5" /> Goal
            </Button>
          }
        />
        {day.isLoading ? (
          <Skeleton className="h-52" />
        ) : (
          <div className="flex flex-col items-center gap-4">
            <WaterGlass pct={total / goal} />
            <p className="text-center">
              <span className="stat text-3xl font-bold">{total}</span>
              <span className="text-muted"> / {goal} ml</span>
            </p>
            <p className="text-sm text-muted">{total >= goal ? 'Goal reached — beautifully hydrated! 🎉' : `${goal - total} ml to go. You've got this!`}</p>
          </div>
        )}
        <div className="mt-5 grid grid-cols-3 gap-2">
          {[100, 250, 500].map((ml) => (
            <Button key={ml} variant="soft" onClick={() => add.mutate(ml)} disabled={add.isPending}>
              +{ml} ml
            </Button>
          ))}
        </div>
        <form onSubmit={submitCustom} className="mt-3 flex gap-2">
          <Input type="number" inputMode="numeric" min={10} max={5000} placeholder="Custom ml" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Custom amount in millilitres" />
          <Button type="submit" loading={add.isPending}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </form>
      </Card>

      <div className="flex flex-col gap-5 lg:col-span-3">
        <Card>
          <CardHeader
            title="History"
            subtitle={`Goal met on ${daysMet} of ${range} days`}
            action={<Tabs value={range} onChange={setRange} options={[{ value: '14', label: '14 days' }, { value: '30', label: '30 days' }]} />}
          />
          {history.isLoading ? <Skeleton className="h-44" /> : <ErrorNote error={history.error} />}
          {history.data && <BarChart bars={bars} goal={goal} goalLabel={`Goal ${goal} ml`} ariaLabel={`Water intake over the last ${range} days`} labelEvery={range === '30' ? 3 : 1} />}
        </Card>

        <Card>
          <CardHeader title="Today's log" subtitle={`${day.data?.logs.length ?? 0} entries`} />
          {day.data && day.data.logs.length === 0 ? (
            <EmptyState icon={<Droplets className="h-6 w-6" />} title="No water logged yet" text="Tap a quick-add button to start your day fresh." />
          ) : (
            <ul className="divide-y divide-border">
              {day.data?.logs
                .slice()
                .reverse()
                .map((l) => (
                  <li key={l.id} className="flex items-center gap-3 py-2.5">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-c1/15 text-c1">
                      <Droplets className="h-4 w-4" />
                    </span>
                    <span className="font-semibold">{l.amountMl} ml</span>
                    <span className="text-sm text-muted">{fmtTime(l.loggedAt, tz)}</span>
                    <Button variant="ghost" size="iconSm" className="ml-auto" onClick={() => del.mutate(l.id)} aria-label={`Delete ${l.amountMl} ml entry`}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
            </ul>
          )}
        </Card>
      </div>

      <Modal
        open={goalOpen}
        onClose={() => setGoalOpen(false)}
        title="Daily water goal"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setGoalOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={updatePrefs.isPending}
              onClick={() => {
                const n = Math.round(Number(goalInput));
                if (!n || n < 250 || n > 10000) return toast.error('Choose between 250 and 10000 ml');
                updatePrefs.mutate(
                  { waterGoalMl: n },
                  {
                    onSuccess: () => {
                      invalidate(['water']);
                      setGoalOpen(false);
                      toast.success('Goal updated');
                    },
                    onError: (e) => toast.error((e as Error).message),
                  },
                );
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <Field label="Goal (ml)" hint="Around 2000–3000 ml suits most adults.">
          {(id) => <Input id={id} type="number" min={250} max={10000} step={50} value={goalInput} onChange={(e) => setGoalInput(e.target.value)} />}
        </Field>
      </Modal>
    </div>
  );
}
