import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { completeCue, type Cue, type Habit } from '@lp/shared';
import { api } from '@/lib/api';
import { useInvalidate } from '@/hooks/useMe';
import { Button, ErrorNote, Field, Modal, Select } from '@/components/ui';
import { cn } from '@/lib/cn';
import { HabitMoment } from '../atomic/HabitMoment';

export const HABIT_ICONS = ['🧘', '🏃', '📚', '💧', '🥗', '😴', '✍️', '🎸', '🧹', '🌱', '💪', '🙏', '🚶', '🦷', '💊', '🎨', '🍳', '📷', '♟️', '💃', '🧶', '🧩', '🎹', '🗣️'];
export const HABIT_COLORS = ['#f59e0b', '#f97316', '#eab308', '#22c55e', '#7c3aed', '#a855f7'];
export const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function describeHabit(h: Pick<Habit, 'frequency' | 'targetPerWeek' | 'daysOfWeek'>) {
  if (h.frequency === 'weekly') return `${h.targetPerWeek ?? 1}× a week`;
  if (h.frequency === 'custom') return (h.daysOfWeek ?? []).map((d) => DAY_LABELS[d]).join(', ');
  return 'Every day';
}

interface HabitForm {
  name: string;
  icon: string;
  color: string;
  frequency: 'daily' | 'weekly' | 'custom';
  targetPerWeek: number;
  daysOfWeek: number[];
  cue: Cue;
}

const blank = (): HabitForm => ({ name: '', icon: HABIT_ICONS[0]!, color: HABIT_COLORS[3]!, frequency: 'daily', targetPerWeek: 3, daysOfWeek: [1, 3, 5], cue: completeCue({}) });

/** Create (habit = null) or edit a habit. */
export function HabitDialog({ open, habit, onClose }: { open: boolean; habit: Habit | null; onClose: () => void }) {
  const invalidate = useInvalidate();
  const [form, setForm] = useState<HabitForm>(blank);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(
      habit
        ? { name: habit.name, icon: habit.icon ?? '', color: habit.color ?? HABIT_COLORS[3]!, frequency: habit.frequency, targetPerWeek: habit.targetPerWeek ?? 3, daysOfWeek: habit.daysOfWeek ?? [], cue: { cueType: habit.cueType, anchorRoutine: habit.anchorRoutine, cueTime: habit.cueTime, dayPeriod: habit.dayPeriod } }
        : blank(),
    );
  }, [open, habit]);

  const save = useMutation({
    mutationFn: (f: HabitForm) => {
      const body = {
        name: f.name,
        icon: f.icon || null,
        color: f.color,
        frequency: f.frequency,
        targetPerWeek: f.frequency === 'weekly' ? f.targetPerWeek : null,
        daysOfWeek: f.frequency === 'custom' ? f.daysOfWeek : null,
        ...f.cue,
      };
      return habit ? api.put(`/habits/${habit.id}`, body) : api.post('/habits', body);
    },
    onSuccess: () => {
      invalidate(['habits']);
      toast.success(habit ? 'Habit updated' : 'Habit added 🌱');
      onClose();
    },
    onError: (e) => setError((e as Error).message),
  });
  const restore = useMutation({
    mutationFn: () => api.post(`/habits/${habit!.id}/restore`),
    onSuccess: () => {
      invalidate(['habits'], ['diary']);
      toast('Back to the full habit.');
      onClose();
    },
    onError: (e) => setError((e as Error).message),
  });

  const submit = () => {
    if (!form.name.trim()) return setError('Give your habit a name');
    if (form.frequency === 'custom' && !form.daysOfWeek.length) return setError('Pick at least one day');
    save.mutate(form);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={habit ? 'Edit habit' : 'New habit'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} onClick={submit}>
            Light this diya
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <HabitMoment name={form.name} onName={(name) => setForm((f) => ({ ...f, name }))} cue={form.cue} onCue={(cue) => setForm((f) => ({ ...f, cue }))} />
        {habit?.isShrunk && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className="min-w-0 break-words">Full habit: {habit.originalName}</span>
            <Button size="sm" variant="soft" loading={restore.isPending} onClick={() => restore.mutate()}>
              Bring it back
            </Button>
          </p>
        )}
        <hr className="border-border" />
        <div>
          <p className="mb-1.5 text-xs font-semibold text-muted">Icon</p>
          <div className="flex flex-wrap gap-1.5">
            {HABIT_ICONS.map((i) => (
              <button
                key={i}
                type="button"
                aria-pressed={form.icon === i}
                aria-label={`Icon ${i}`}
                onClick={() => setForm({ ...form, icon: i })}
                className={cn('grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-xl transition', form.icon === i ? 'bg-primary-soft ring-2 ring-primary' : 'bg-surface-2')}
              >
                {i}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-semibold text-muted">Colour</p>
          <div className="flex gap-2">
            {HABIT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={form.color === c}
                aria-label={`Colour ${c}`}
                onClick={() => setForm({ ...form, color: c })}
                className={cn('h-9 w-9 cursor-pointer rounded-full transition', form.color === c && 'ring-4 ring-ring ring-offset-2 ring-offset-bg')}
                style={{ background: c }}
              />
            ))}
          </div>
        </div>
        <Field label="How often">
          {(id) => (
            <Select id={id} value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as HabitForm['frequency'] })}>
              <option value="daily">Every day</option>
              <option value="weekly">A number of times a week</option>
              <option value="custom">Specific days</option>
            </Select>
          )}
        </Field>
        {form.frequency === 'weekly' && (
          <Field label="Times a week">
            {(id) => (
              <Select id={id} value={form.targetPerWeek} onChange={(e) => setForm({ ...form, targetPerWeek: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n} value={n}>
                    {n}× a week
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {form.frequency === 'custom' && (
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
        <ErrorNote error={error ? new Error(error) : null} />
      </div>
    </Modal>
  );
}
