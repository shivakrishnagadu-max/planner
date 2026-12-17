import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Moon, Pencil, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { SleepLog } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate, useMe } from '@/hooks/useMe';
import { addDays, atLocalTime, fmtDate, fmtDuration, fmtTime, fromLocalInput, toLocalInput, useTimeZone, useToday } from '@/lib/dates';
import { Button, Card, CardHeader, EmptyState, ErrorNote, Field, Input, Modal, Skeleton, Tabs, Textarea } from '@/components/ui';
import { cn } from '@/lib/cn';
import { BarChart } from './charts';

const QUALITY_COLOR = ['var(--c5)', 'var(--danger)', 'var(--c3)', 'var(--c6)', 'var(--c1)', 'var(--c4)'];
const QUALITY_LABEL = ['', 'Poor', 'Restless', 'Okay', 'Good', 'Excellent'];

function Stars({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Sleep quality">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} – ${QUALITY_LABEL[n]}`}
          onClick={() => onChange(value === n ? null : n)}
          className="cursor-pointer rounded-md p-1 transition hover:scale-110"
        >
          <Star className={cn('h-6 w-6', value && n <= value ? 'fill-accent-2 text-accent-2' : 'text-muted')} />
        </button>
      ))}
    </div>
  );
}

interface FormState {
  id?: string;
  bedtime: string;
  wakeTime: string;
  quality: number | null;
  notes: string;
}

export function SleepTab() {
  const tz = useTimeZone();
  const today = useToday();
  const me = useMe();
  const invalidate = useInvalidate();
  const goalMin = me.data?.preferences.sleepGoalMinutes ?? 480;
  const [range, setRange] = useState<'7' | '30'>('7');
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const from = addDays(today, -(Number(range) - 1));
  const list = useQuery({ queryKey: qk.sleep(from, today), queryFn: () => api.get<SleepLog[]>(`/health/sleep${qs({ from, to: today })}`) });
  // Always fetch the last 30 days for the log list.
  const listFrom = addDays(today, -29);
  const recent = useQuery({ queryKey: qk.sleep(listFrom, today), queryFn: () => api.get<SleepLog[]>(`/health/sleep${qs({ from: listFrom, to: today })}`) });

  const defaults = (): FormState => ({
    bedtime: toLocalInput(atLocalTime(addDays(today, -1), '23:00', tz), tz),
    wakeTime: toLocalInput(atLocalTime(today, '07:00', tz), tz),
    quality: null,
    notes: '',
  });

  const save = useMutation({
    mutationFn: (f: FormState) => {
      const body = { bedtime: fromLocalInput(f.bedtime, tz), wakeTime: fromLocalInput(f.wakeTime, tz), quality: f.quality, notes: f.notes || null };
      return f.id ? api.put(`/health/sleep/${f.id}`, body) : api.post('/health/sleep', body);
    },
    onSuccess: (_d, f) => {
      invalidate(['sleep']);
      setForm(null);
      toast.success(f.id ? 'Sleep updated' : 'Sleep logged 😴');
    },
    onError: (e) => setError((e as Error).message),
  });
  const del = useMutation({
    mutationFn: (id: string) => api.del(`/health/sleep/${id}`),
    onSuccess: () => {
      invalidate(['sleep']);
      toast.success('Sleep entry deleted');
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const byDate = new Map<string, SleepLog>();
  for (const s of list.data ?? []) if (!byDate.has(s.date)) byDate.set(s.date, s);
  const bars = Array.from({ length: Number(range) }, (_, i) => {
    const date = addDays(from, i);
    const s = byDate.get(date);
    return {
      key: date,
      label: range === '7' ? fmtDate(date, { weekday: 'short' }) : fmtDate(date, { day: 'numeric' }),
      value: s ? s.durationMinutes / 60 : 0,
      color: QUALITY_COLOR[s?.quality ?? 0],
      title: s ? `${fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}: ${fmtDuration(s.durationMinutes)}${s.quality ? `, ${QUALITY_LABEL[s.quality]}` : ''}` : `${fmtDate(date)}: no record`,
    };
  });
  const logged = (list.data ?? []).map((s) => s.durationMinutes);
  const avg = logged.length ? Math.round(logged.reduce((a, b) => a + b, 0) / logged.length) : null;
  const last = recent.data?.[0];

  const open = (f: FormState) => {
    setError(null);
    setForm(f);
  };

  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <Card className="lg:col-span-2">
        <CardHeader title="Last night" icon={<Moon className="h-5 w-5" />} action={<Button size="sm" onClick={() => open(defaults())}>Log sleep</Button>} />
        {recent.isLoading ? (
          <Skeleton className="h-28" />
        ) : last ? (
          <div className="space-y-2">
            <p>
              <span className="stat text-4xl font-bold">{fmtDuration(last.durationMinutes)}</span>
            </p>
            <p className="text-sm text-muted">
              {fmtTime(last.bedtime, tz)} → {fmtTime(last.wakeTime, tz)} · {fmtDate(last.date, { weekday: 'short', day: 'numeric', month: 'short' })}
            </p>
            {last.quality && <p className="text-sm">Quality: {'⭐'.repeat(last.quality)} {QUALITY_LABEL[last.quality]}</p>}
            <p className="text-sm text-muted">
              {last.durationMinutes >= goalMin ? 'You met your sleep goal. Well rested! 🌙' : `${fmtDuration(goalMin - last.durationMinutes)} short of your ${fmtDuration(goalMin)} goal.`}
            </p>
          </div>
        ) : (
          <EmptyState icon={<Moon className="h-6 w-6" />} title="No sleep logged yet" text="Log last night's sleep to start seeing your trends." action={<Button onClick={() => open(defaults())}>Log sleep</Button>} />
        )}
      </Card>

      <Card className="lg:col-span-3">
        <CardHeader
          title="Sleep trend"
          subtitle={avg !== null ? `Average ${fmtDuration(avg)} · goal ${fmtDuration(goalMin)}` : 'No records in this range'}
          action={<Tabs value={range} onChange={setRange} options={[{ value: '7', label: 'Week' }, { value: '30', label: 'Month' }]} />}
        />
        {list.isLoading ? <Skeleton className="h-44" /> : <ErrorNote error={list.error} />}
        {list.data && <BarChart bars={bars} goal={goalMin / 60} goalLabel={`Goal ${fmtDuration(goalMin)}`} ariaLabel={`Hours slept over the last ${range} days, coloured by quality`} labelEvery={range === '30' ? 3 : 1} />}
        <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-muted" aria-hidden>
          {[1, 2, 3, 4, 5].map((q) => (
            <span key={q} className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: QUALITY_COLOR[q] }} /> {QUALITY_LABEL[q]}
            </span>
          ))}
        </div>
      </Card>

      <Card className="lg:col-span-5">
        <CardHeader title="Recent nights" subtitle="Last 30 days" />
        {recent.data && recent.data.length === 0 && <p className="text-sm text-muted">Nothing here yet.</p>}
        <ul className="divide-y divide-border">
          {recent.data?.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <span className="w-28 font-semibold">{fmtDate(s.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
              <span className="stat font-semibold">{fmtDuration(s.durationMinutes)}</span>
              <span className="text-sm text-muted">
                {fmtTime(s.bedtime, tz)} → {fmtTime(s.wakeTime, tz)}
              </span>
              {s.quality && <span className="text-sm">{'⭐'.repeat(s.quality)}</span>}
              {s.notes && <span className="min-w-0 flex-1 truncate text-sm text-muted">“{s.notes}”</span>}
              <span className="ml-auto flex gap-1">
                <Button variant="ghost" size="iconSm" aria-label="Edit sleep entry" onClick={() => open({ id: s.id, bedtime: toLocalInput(s.bedtime, tz), wakeTime: toLocalInput(s.wakeTime, tz), quality: s.quality, notes: s.notes ?? '' })}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="iconSm" aria-label="Delete sleep entry" onClick={() => confirm('Delete this sleep entry?') && del.mutate(s.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Edit sleep' : 'Log sleep'}
        footer={
          <>
            <Button variant="outline" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button loading={save.isPending} onClick={() => form && save.mutate(form)}>
              Save
            </Button>
          </>
        }
      >
        {form && (
          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Went to bed">{(id) => <Input id={id} type="datetime-local" value={form.bedtime} onChange={(e) => setForm({ ...form, bedtime: e.target.value })} />}</Field>
              <Field label="Woke up">{(id) => <Input id={id} type="datetime-local" value={form.wakeTime} onChange={(e) => setForm({ ...form, wakeTime: e.target.value })} />}</Field>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted">Quality</p>
              <Stars value={form.quality} onChange={(quality) => setForm({ ...form, quality })} />
            </div>
            <Field label="Notes (optional)">{(id) => <Textarea id={id} maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Dreams, interruptions, how you feel…" />}</Field>
            <ErrorNote error={error ? new Error(error) : null} />
          </div>
        )}
      </Modal>
    </div>
  );
}
