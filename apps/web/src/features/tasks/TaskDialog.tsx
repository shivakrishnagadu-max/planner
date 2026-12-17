import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Check, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { TaskInput, type Task } from '@lp/shared';
import { api } from '@/lib/api';
import { fromLocalInput, toLocalInput, useTimeZone } from '@/lib/dates';
import { useInvalidate } from '@/hooks/useMe';
import { Button, ErrorNote, Field, Input, Modal, Select, Switch, Textarea } from '@/components/ui';

export const TASK_CATEGORIES = ['work', 'personal', 'home', 'health', 'errand', 'learning', 'other'] as const;
export const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;

const FormSchema = z.object({
  title: z.string().trim().min(1, 'What needs doing?').max(200),
  description: z.string().max(4000),
  priority: z.enum(PRIORITIES),
  category: z.enum(TASK_CATEGORIES),
  dueAt: z.string(),
  estimateMinutes: z.string().refine((v) => v === '' || (Number(v) >= 5 && Number(v) <= 1440), 'Between 5 and 1440 minutes'),
  isTopPriority: z.boolean(),
});
type FormValues = z.infer<typeof FormSchema>;

export function TaskDialog({ open, onClose, task }: { open: boolean; onClose: () => void; task?: Task | null }) {
  const tz = useTimeZone();
  const invalidate = useInvalidate();
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { register, handleSubmit, reset, watch, setValue, formState } = useForm<FormValues>({ resolver: zodResolver(FormSchema) });
  const top = watch('isTopPriority');

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    reset({
      title: task?.title ?? '',
      description: task?.description ?? '',
      priority: task?.priority ?? 'medium',
      category: task && (TASK_CATEGORIES as readonly string[]).includes(task.category) ? (task.category as FormValues['category']) : 'personal',
      dueAt: task?.dueAt ? toLocalInput(task.dueAt, tz) : '',
      estimateMinutes: task?.estimateMinutes ? String(task.estimateMinutes) : '',
      isTopPriority: task?.isTopPriority ?? false,
    });
  }, [open, task, reset, tz]);

  const save = async (v: FormValues) => {
    setSaving(true);
    setError(null);
    try {
      const body = TaskInput.partial().parse({
        title: v.title,
        description: v.description || null,
        priority: v.priority,
        category: v.category,
        dueAt: v.dueAt ? fromLocalInput(v.dueAt, tz) : null,
        estimateMinutes: v.estimateMinutes ? Number(v.estimateMinutes) : null,
        isTopPriority: v.isTopPriority,
      });
      if (task) await api.put(`/tasks/${task.id}`, body);
      else await api.post('/tasks', body);
      invalidate(['tasks']);
      toast.success(task ? 'Task updated' : 'Task added ✅');
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!task) return;
    setSaving(true);
    try {
      await api.del(`/tasks/${task.id}`);
      invalidate(['tasks']);
      toast.success('Task deleted');
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={task ? 'Edit task' : 'New task'}
      footer={
        <>
          {task &&
            (confirmDelete ? (
              <Button variant="danger" className="mr-auto" loading={saving} onClick={remove}>
                Confirm delete
              </Button>
            ) : (
              <Button variant="ghost" className="mr-auto" onClick={() => setConfirmDelete(true)}>
                <Trash2 className="h-4 w-4" /> Delete
              </Button>
            ))}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={saving} onClick={handleSubmit(save)}>
            <Check className="h-4 w-4" /> {task ? 'Save' : 'Add task'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit(save)} className="grid gap-4 sm:grid-cols-2">
        <Field label="Task" error={formState.errors.title?.message} className="sm:col-span-2">
          {(id) => <Input id={id} placeholder="Book dentist appointment" {...register('title')} />}
        </Field>
        <Field label="Priority">
          {(id) => (
            <Select id={id} {...register('priority')}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p[0]!.toUpperCase() + p.slice(1)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Category">
          {(id) => (
            <Select id={id} {...register('category')}>
              {TASK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c[0]!.toUpperCase() + c.slice(1)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Due" hint="Optional">
          {(id) => <Input id={id} type="datetime-local" {...register('dueAt')} />}
        </Field>
        <Field label="Estimated minutes" error={formState.errors.estimateMinutes?.message} hint="Helps Plan My Day">
          {(id) => <Input id={id} type="number" min={5} max={1440} step={5} placeholder="30" {...register('estimateMinutes')} />}
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          {(id) => <Textarea id={id} placeholder="Details, links, sub-steps…" {...register('description')} />}
        </Field>
        <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 sm:col-span-2">
          <div>
            <p className="text-sm font-semibold">Top priority today</p>
            <p className="text-xs text-muted">Shows in your dashboard's top three</p>
          </div>
          <Switch checked={Boolean(top)} onChange={(v) => setValue('isTopPriority', v)} label="Top priority" />
        </div>
        <div className="sm:col-span-2">
          <ErrorNote error={error} />
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
