/** Medicine schedules: add, edit, pause, delete. Today's doses are taken in TodayCheckins. */
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Pencil, Pill, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import type { Medicine } from '@lp/shared';
import { api } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { useToday } from '@/lib/dates';
import { Badge, Button, EmptyState, ErrorNote, Field, Input, Modal, Select, Skeleton, Switch, Textarea } from '@/components/ui';
import { cn } from '@/lib/cn';
import { DAY_LABELS } from './HabitDialog';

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

export function MedicineManager({ compact = false }: { compact?: boolean } = {}) {
  const today = useToday();
  const invalidate = useInvalidate();
  const [form, setForm] = useState<MedForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newTime, setNewTime] = useState('08:00');
  const meds = useQuery({ queryKey: qk.medicines, queryFn: () => api.get<Medicine[]>('/medicines') });
  const refresh = () => invalidate(['medicines'], ['reminders']);
  const onErr = (e: unknown) => toast.error((e as Error).message);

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
  const toggleActive = useMutation({ mutationFn: (m: Medicine) => api.put(`/medicines/${m.id}`, { active: !m.active }), onSuccess: refresh, onError: onErr });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/medicines/${id}`),
    onSuccess: () => {
      refresh();
      toast.success('Medicine removed');
    },
    onError: onErr,
  });
  const logNow = useMutation({
    mutationFn: (m: Medicine) => api.post(`/medicines/${m.id}/logs`, { status: 'taken', scheduledFor: null }),
    onSuccess: (_d, m) => {
      refresh();
      toast.success(`Logged ${m.name}`);
    },
    onError: onErr,
  });

  const blank = (): MedForm => ({ name: '', dosage: '', frequency: 'daily', daysOfWeek: [], times: ['09:00'], startDate: today, endDate: '', remind: true, notes: '' });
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

  const edit = (m: Medicine) =>
    open({ id: m.id, name: m.name, dosage: m.dosage ?? '', frequency: m.frequency, daysOfWeek: m.daysOfWeek ?? [], times: m.times, startDate: m.startDate, endDate: m.endDate ?? '', remind: m.remind, notes: m.notes ?? '' });
  const editingMed = form?.id ? meds.data?.find((m) => m.id === form.id) : undefined;

  return (
    <div>
      {compact ? (
        // Short version for the Track page: one line per medicine, editing and deleting in the dialog.
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 flex items-center gap-1.5 text-sm font-bold">
            <Pill className="h-4 w-4 text-primary" /> Medicines
          </span>
          {meds.isLoading && <Skeleton className="h-8 w-40" />}
          {meds.data?.length === 0 && <span className="text-sm text-muted">None — add one if you'd like dose reminders.</span>}
          {meds.data?.map((m) => (
            <button
              key={m.id}
              onClick={() => edit(m)}
              aria-label={`Edit ${m.name}`}
              className={cn('flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 py-1.5 text-sm hover:border-primary', !m.active && 'opacity-60')}
            >
              <span className="font-semibold">{m.name}</span>
              {m.dosage && <span className="text-muted">· {m.dosage}</span>}
              <span className="text-xs text-muted">· {m.frequency === 'as_needed' ? 'as needed' : m.times.join(', ')}</span>
              {!m.active && <span className="text-xs font-semibold">paused</span>}
            </button>
          ))}
          <Button size="sm" variant="ghost" onClick={() => open(blank())}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </div>
      ) : (
        <>
      {meds.isLoading && <Skeleton className="h-24" />}
      <ErrorNote error={meds.error} />
      {meds.data?.length === 0 && <EmptyState icon={<Pill className="h-6 w-6" />} title="No medicines" text="Add one to get a reminder at each dose time." />}
      <ul className="divide-y divide-border">
        {meds.data?.map((m) => (
          <li key={m.id} className={cn('flex flex-wrap items-center gap-2 py-2.5', !m.active && 'opacity-60')}>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {m.name}
                {m.dosage && <span className="font-normal text-muted"> · {m.dosage}</span>}
              </p>
              <div className="mt-0.5 flex flex-wrap gap-1">
                <Badge>{m.frequency === 'as_needed' ? 'As needed' : m.frequency === 'weekly' ? (m.daysOfWeek ?? []).map((d) => DAY_LABELS[d]).join(', ') : 'Daily'}</Badge>
                {m.times.map((t) => (
                  <Badge key={t}>{t}</Badge>
                ))}
              </div>
            </div>
            {m.active && m.frequency === 'as_needed' && (
              <Button size="sm" variant="soft" onClick={() => logNow.mutate(m)}>
                Took it now
              </Button>
            )}
            <Switch checked={m.active} onChange={() => toggleActive.mutate(m)} label={`${m.name} active`} />
            <Button variant="ghost" size="iconSm" aria-label={`Edit ${m.name}`} onClick={() => edit(m)}>
              <Pencil className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="iconSm" aria-label={`Delete ${m.name}`} onClick={() => confirm(`Delete ${m.name} and its history?`) && remove.mutate(m.id)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="ghost" className="mt-2" onClick={() => open(blank())}>
        <Plus className="h-4 w-4" /> Add medicine
      </Button>
        </>
      )}

      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Edit medicine' : 'Add medicine'}
        footer={
          <>
            {editingMed && (
              <span className="mr-auto flex gap-1">
                <Button variant="ghost" size="sm" onClick={() => (toggleActive.mutate(editingMed), setForm(null))}>
                  {editingMed.active ? 'Pause' : 'Resume'}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => confirm(`Delete ${editingMed.name} and its history?`) && (remove.mutate(editingMed.id), setForm(null))}>
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
              </span>
            )}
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
                <p className="text-sm font-semibold">Remind me at each dose time</p>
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
