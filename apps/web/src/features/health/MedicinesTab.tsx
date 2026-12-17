import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, Clock, History, Pencil, Pill, Plus, SkipForward, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import type { Medicine, MedicineDose, MedicineLog } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { addDays, fmtDate, fmtDateTime, fmtTime, useTimeZone, useToday } from '@/lib/dates';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorNote, Field, Input, Modal, Select, Skeleton, Switch, Textarea } from '@/components/ui';
import { cn } from '@/lib/cn';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface MedForm {
  id?: string;
  name: string;
  dosage: string;
  frequency: 'daily' | 'weekly' | 'as_needed';
  daysOfWeek: number[];
  times: string[];
  startDate: string;
  endDate: string;
  remind: boolean;
  notes: string;
}

const STATUS_TONE = { taken: 'success', skipped: 'warning', due: 'danger', upcoming: 'default' } as const;

export function MedicinesTab() {
  const tz = useTimeZone();
  const today = useToday();
  const invalidate = useInvalidate();
  const [form, setForm] = useState<MedForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newTime, setNewTime] = useState('08:00');
  const histFrom = addDays(today, -29);

  const meds = useQuery({ queryKey: qk.medicines, queryFn: () => api.get<Medicine[]>('/medicines') });
  const doses = useQuery({ queryKey: qk.doses(today), queryFn: () => api.get<MedicineDose[]>(`/medicines/doses${qs({ date: today })}`) });
  const logs = useQuery({ queryKey: qk.medicineLogs(histFrom, today), queryFn: () => api.get<MedicineLog[]>(`/medicines/logs${qs({ from: histFrom, to: today })}`) });

  const refresh = () => invalidate(['medicines'], ['reminders']);

  const save = useMutation({
    mutationFn: (f: MedForm) => {
      const body = {
        name: f.name,
        dosage: f.dosage || null,
        frequency: f.frequency,
        daysOfWeek: f.frequency === 'weekly' ? f.daysOfWeek : null,
        times: f.frequency === 'as_needed' ? [] : f.times,
        startDate: f.startDate,
        endDate: f.endDate || null,
        remind: f.remind,
        notes: f.notes || null,
      };
      return f.id ? api.put(`/medicines/${f.id}`, body) : api.post('/medicines', body);
    },
    onSuccess: (_d, f) => {
      refresh();
      setForm(null);
      toast.success(f.id ? 'Medicine updated' : 'Medicine added 💊');
    },
    onError: (e) => setError((e as Error).message),
  });
  const toggleActive = useMutation({
    mutationFn: (m: Medicine) => api.put(`/medicines/${m.id}`, { active: !m.active }),
    onSuccess: refresh,
    onError: (e) => toast.error((e as Error).message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/medicines/${id}`),
    onSuccess: () => {
      refresh();
      toast.success('Medicine removed');
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const log = useMutation({
    mutationFn: (v: { medicineId: string; status: 'taken' | 'skipped'; scheduledFor?: string }) =>
      api.post(`/medicines/${v.medicineId}/logs`, { status: v.status, scheduledFor: v.scheduledFor ?? null }),
    onSuccess: (_d, v) => {
      refresh();
      toast.success(v.status === 'taken' ? 'Marked as taken ✅' : 'Marked as skipped');
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const delLog = useMutation({
    mutationFn: (id: string) => api.del(`/medicines/logs/${id}`),
    onSuccess: () => {
      refresh();
      toast.success('Log removed');
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const blank = (): MedForm => ({ name: '', dosage: '', frequency: 'daily', daysOfWeek: [], times: ['09:00'], startDate: today, endDate: '', remind: true, notes: '' });
  const edit = (m: Medicine): MedForm => ({
    id: m.id,
    name: m.name,
    dosage: m.dosage ?? '',
    frequency: m.frequency,
    daysOfWeek: m.daysOfWeek ?? [],
    times: m.times,
    startDate: m.startDate,
    endDate: m.endDate ?? '',
    remind: m.remind,
    notes: m.notes ?? '',
  });
  const open = (f: MedForm) => {
    setError(null);
    setForm(f);
  };

  const submit = () => {
    if (!form) return;
    if (!form.name.trim()) return setError('Give the medicine a name');
    if (form.frequency !== 'as_needed' && !form.times.length) return setError('Add at least one time');
    if (form.frequency === 'weekly' && !form.daysOfWeek.length) return setError('Pick at least one day');
    save.mutate(form);
  };

  const asNeeded = (meds.data ?? []).filter((m) => m.active && m.frequency === 'as_needed');

  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <Card className="lg:col-span-2">
        <CardHeader title="Today's doses" subtitle={fmtDate(today)} icon={<Clock className="h-5 w-5" />} />
        {doses.isLoading ? (
          <Skeleton className="h-32" />
        ) : doses.data?.length ? (
          <ul className="space-y-2">
            {doses.data.map((d) => (
              <li key={`${d.medicineId}-${d.scheduledFor}`} className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {d.name} {d.dosage && <span className="font-normal text-muted">· {d.dosage}</span>}
                  </p>
                  <p className="text-xs text-muted">{fmtTime(d.scheduledFor, tz)}</p>
                </div>
                <Badge tone={STATUS_TONE[d.status]}>{d.status}</Badge>
                <div className="flex gap-1">
                  <Button size="iconSm" variant={d.status === 'taken' ? 'primary' : 'outline'} aria-label={`Mark ${d.name} taken`} onClick={() => log.mutate({ medicineId: d.medicineId, status: 'taken', scheduledFor: d.scheduledFor })}>
                    <Check className="h-4 w-4" />
                  </Button>
                  <Button size="iconSm" variant={d.status === 'skipped' ? 'soft' : 'outline'} aria-label={`Mark ${d.name} skipped`} onClick={() => log.mutate({ medicineId: d.medicineId, status: 'skipped', scheduledFor: d.scheduledFor })}>
                    <SkipForward className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Pill className="h-6 w-6" />} title="No doses scheduled today" text="Add a medicine with set times and it will appear here." />
        )}
        {asNeeded.length > 0 && (
          <div className="mt-4 border-t border-border pt-4">
            <p className="mb-2 text-xs font-semibold text-muted">As needed</p>
            <div className="flex flex-wrap gap-2">
              {asNeeded.map((m) => (
                <Button key={m.id} size="sm" variant="soft" onClick={() => log.mutate({ medicineId: m.id, status: 'taken' })}>
                  <Plus className="h-3.5 w-3.5" /> Log {m.name} now
                </Button>
              ))}
            </div>
          </div>
        )}
      </Card>

      <Card className="lg:col-span-3">
        <CardHeader title="My medicines" icon={<Pill className="h-5 w-5" />} action={<Button size="sm" onClick={() => open(blank())}><Plus className="h-4 w-4" /> Add</Button>} />
        {meds.isLoading && <Skeleton className="h-32" />}
        <ErrorNote error={meds.error} />
        {meds.data?.length === 0 && <EmptyState icon={<Pill className="h-6 w-6" />} title="No medicines yet" text="Add medicines to get gentle reminders and track every dose." />}
        <ul className="grid gap-3 sm:grid-cols-2">
          {meds.data?.map((m) => (
            <li key={m.id} className={cn('rounded-2xl border border-border p-4 transition', !m.active && 'opacity-60')}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-bold">{m.name}</p>
                  <p className="text-xs text-muted">{m.dosage || 'No dosage set'}</p>
                </div>
                <Switch checked={m.active} onChange={() => toggleActive.mutate(m)} label={`${m.name} active`} />
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge tone="primary">{m.frequency === 'as_needed' ? 'As needed' : m.frequency === 'weekly' ? (m.daysOfWeek ?? []).map((d) => DAY_LABELS[d]).join(', ') : 'Daily'}</Badge>
                {m.times.map((t) => (
                  <Badge key={t}>{t}</Badge>
                ))}
                {m.remind && m.frequency !== 'as_needed' && <Badge tone="accent">🔔 Reminders</Badge>}
              </div>
              <p className="mt-2 text-xs text-muted">
                From {fmtDate(m.startDate, { day: 'numeric', month: 'short', year: 'numeric' })}
                {m.endDate ? ` to ${fmtDate(m.endDate, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
              </p>
              <div className="mt-2 flex justify-end gap-1">
                <Button variant="ghost" size="iconSm" aria-label={`Edit ${m.name}`} onClick={() => open(edit(m))}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="iconSm" aria-label={`Delete ${m.name}`} onClick={() => confirm(`Delete ${m.name} and its history?`) && remove.mutate(m.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="lg:col-span-5">
        <CardHeader title="History" subtitle="Last 30 days" icon={<History className="h-5 w-5" />} />
        {logs.data?.length === 0 && <p className="text-sm text-muted">No doses logged in the last 30 days.</p>}
        <ul className="divide-y divide-border">
          {logs.data?.map((l) => (
            <li key={l.id} className="flex items-center gap-3 py-2.5">
              <span className={cn('grid h-8 w-8 place-items-center rounded-lg', l.status === 'taken' ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning')}>
                {l.status === 'taken' ? <Check className="h-4 w-4" /> : <SkipForward className="h-4 w-4" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">
                  {l.status === 'taken' ? 'Took' : 'Skipped'} {l.medicineName}
                </p>
                <p className="text-xs text-muted">
                  {fmtDateTime(l.loggedAt, tz)}
                  {l.scheduledFor ? ` · scheduled ${fmtTime(l.scheduledFor, tz)}` : ''}
                </p>
              </div>
              <Button variant="ghost" size="iconSm" aria-label="Delete log" onClick={() => delLog.mutate(l.id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      </Card>

      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Edit medicine' : 'Add medicine'}
        footer={
          <>
            <Button variant="outline" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button loading={save.isPending} onClick={submit}>
              Save
            </Button>
          </>
        }
      >
        {form && (
          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name">{(id) => <Input id={id} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Vitamin D" />}</Field>
              <Field label="Dosage">{(id) => <Input id={id} maxLength={120} value={form.dosage} onChange={(e) => setForm({ ...form, dosage: e.target.value })} placeholder="e.g. 1 tablet, 500 mg" />}</Field>
            </div>
            <Field label="How often">
              {(id) => (
                <Select id={id} value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as MedForm['frequency'] })}>
                  <option value="daily">Every day</option>
                  <option value="weekly">Specific days of the week</option>
                  <option value="as_needed">As needed</option>
                </Select>
              )}
            </Field>
            {form.frequency === 'weekly' && (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-muted">Days</p>
                <div className="flex flex-wrap gap-1.5">
                  {DAY_LABELS.map((d, i) => {
                    const on = form.daysOfWeek.includes(i);
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setForm({ ...form, daysOfWeek: on ? form.daysOfWeek.filter((x) => x !== i) : [...form.daysOfWeek, i].sort() })}
                        className={cn('cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition', on ? 'bg-primary text-on-primary' : 'bg-surface-2 text-muted')}
                      >
                        {d}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {form.frequency !== 'as_needed' && (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-muted">Times</p>
                <div className="flex flex-wrap items-center gap-2">
                  {form.times.map((t) => (
                    <span key={t} className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-3 py-1 text-sm font-semibold text-primary">
                      {t}
                      <button type="button" className="cursor-pointer" aria-label={`Remove ${t}`} onClick={() => setForm({ ...form, times: form.times.filter((x) => x !== t) })}>
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                  <Input type="time" className="w-32" value={newTime} onChange={(e) => setNewTime(e.target.value)} aria-label="New dose time" />
                  <Button
                    size="sm"
                    variant="soft"
                    type="button"
                    onClick={() => {
                      if (!newTime || form.times.includes(newTime) || form.times.length >= 8) return;
                      setForm({ ...form, times: [...form.times, newTime].sort() });
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add time
                  </Button>
                </div>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Start date">{(id) => <Input id={id} type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />}</Field>
              <Field label="End date (optional)">{(id) => <Input id={id} type="date" min={form.startDate} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />}</Field>
            </div>
            {form.frequency !== 'as_needed' && (
              <div className="flex items-center justify-between rounded-xl bg-surface-2 p-3">
                <div>
                  <p className="text-sm font-semibold">Remind me</p>
                  <p className="text-xs text-muted">Get a reminder at each dose time</p>
                </div>
                <Switch checked={form.remind} onChange={(remind) => setForm({ ...form, remind })} label="Remind me" />
              </div>
            )}
            <Field label="Notes (optional)">{(id) => <Textarea id={id} maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Take with food…" />}</Field>
            <ErrorNote error={error ? new Error(error) : null} />
          </div>
        )}
      </Modal>
    </div>
  );
}
