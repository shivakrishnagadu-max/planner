import { useEffect, useState } from 'react';
import { Bell, Check, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { MAX_MUST_DO, type Task } from '@lp/shared';
import { api } from '@/lib/api';
import { localTime, useTimeZone } from '@/lib/dates';
import { useInvalidate, useMe } from '@/hooks/useMe';
import { WhenPicker } from './WhenPicker';
import { Button, ErrorNote, Field, Input, Modal, Switch, Textarea } from '@/components/ui';

/**
 * A task is a title, an optional due time, an optional "must do today" star (at most
 * MAX_MUST_DO) and an optional "remind me". Priority, category and estimates are no longer asked
 * for; existing values stay untouched because updates only send these fields.
 */
export function TaskDialog({ open, onClose, task, defaults }: { open: boolean; onClose: () => void; task?: Task | null; defaults?: { dueAt?: string; mustDo?: boolean } }) {
  const tz = useTimeZone();
  const invalidate = useInvalidate();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState<string | null>(null);
  const [timed, setTimed] = useState(false);
  const dayEnd = useMe().data?.preferences.dayEnd ?? '22:00';
  const [mustDo, setMustDo] = useState(false);
  const [remind, setRemind] = useState(false);
  const [notes, setNotes] = useState('');
  const [showNotes, setShowNotes] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    setTitle(task?.title ?? '');
    const start = task?.dueAt ?? defaults?.dueAt ?? null;
    setDue(start);
    const t = start ? localTime(new Date(start), tz) : null;
    setTimed(Boolean(t && t !== dayEnd && t !== '23:59'));
    setMustDo(task?.isTopPriority ?? defaults?.mustDo ?? false);
    setRemind(task?.remind ?? false);
    setNotes(task?.description ?? '');
    setShowNotes(Boolean(task?.description));
  }, [open, task, defaults, tz]);

  const save = async () => {
    if (!title.trim()) return setError(new Error('What needs doing?'));
    setSaving(true);
    setError(null);
    try {
      const body = {
        title: title.trim(),
        description: notes.trim() || null,
        dueAt: due,
        isTopPriority: mustDo,
        // A reminder needs a clock time; "any time" tasks don't get one.
        remind: remind && timed,
      };
      if (task) await api.put(`/tasks/${task.id}`, body);
      else await api.post('/tasks', body);
      invalidate(['tasks'], ['reminders']);
      toast.success(task ? 'Task updated' : 'Task added');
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
      invalidate(['tasks'], ['reminders']);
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
          <Button loading={saving} onClick={save}>
            <Check className="h-4 w-4" /> {task ? 'Save' : 'Add task'}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="space-y-4"
      >
        <Field label="Task">{(id) => <Input id={id} placeholder="Book dentist appointment" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
        <WhenPicker value={due} onChange={setDue} onTimedChange={setTimed} />
        <div className="space-y-2 rounded-2xl bg-surface-2 p-3">
          <label className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Star className="h-4 w-4 text-accent-2" /> Must do today
              <span className="text-xs font-normal text-muted">(up to {MAX_MUST_DO})</span>
            </span>
            <Switch checked={mustDo} onChange={setMustDo} label="Must do today" />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Bell className="h-4 w-4 text-primary" /> Remind me
              <span className="text-xs font-normal text-muted">{timed ? 'at that time' : 'pick a time first'}</span>
            </span>
            <Switch checked={remind && timed} onChange={(v) => timed && setRemind(v)} label="Remind me" />
          </label>
        </div>
        {showNotes ? (
          <Field label="Notes">{(id) => <Textarea id={id} rows={3} maxLength={4000} placeholder="Details, links…" value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
        ) : (
          <button type="button" onClick={() => setShowNotes(true)} className="cursor-pointer text-sm font-semibold text-primary">
            + Add notes
          </button>
        )}
        <ErrorNote error={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
