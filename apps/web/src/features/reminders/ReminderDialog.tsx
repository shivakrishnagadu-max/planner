import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { ReminderInput, RRuleString, describeRule, type Reminder } from '@lp/shared';
import { api } from '@/lib/api';
import { fromLocalInput, toLocalInput, useTimeZone } from '@/lib/dates';
import { useInvalidate } from '@/hooks/useMe';
import { Button, ErrorNote, Field, Input, Modal, Select, Textarea } from '@/components/ui';

export const REPEAT_PRESETS = [
  { value: '', label: 'One time' },
  { value: 'FREQ=DAILY', label: 'Daily' },
  { value: 'FREQ=WEEKLY', label: 'Weekly' },
  { value: 'FREQ=MONTHLY', label: 'Monthly' },
  { value: 'FREQ=HOURLY;INTERVAL=2', label: 'Every 2 hours' },
  { value: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', label: 'Weekdays' },
  { value: 'custom', label: 'Custom rule…' },
] as const;

const presetOf = (rrule: string | null | undefined) => (!rrule ? '' : REPEAT_PRESETS.some((p) => p.value === rrule) ? rrule : 'custom');

const FormSchema = z
  .object({
    title: z.string().trim().min(1, 'What should I remind you about?').max(200),
    notes: z.string().max(2000),
    startAt: z.string().min(1, 'Pick a date and time'),
    repeat: z.string(),
    customRule: z.string(),
    priority: z.enum(['low', 'medium', 'high', 'urgent']),
    inApp: z.boolean(),
    browser: z.boolean(),
  })
  .refine((v) => v.repeat !== 'custom' || RRuleString.safeParse(v.customRule.trim()).success, { message: 'Enter a valid rule, e.g. FREQ=WEEKLY;BYDAY=SU', path: ['customRule'] })
  .refine((v) => v.inApp || v.browser, { message: 'Choose at least one way to be notified', path: ['browser'] });
type FormValues = z.infer<typeof FormSchema>;

function defaultStart(tz: string) {
  const d = new Date(Date.now() + 60 * 60_000);
  d.setMinutes(0, 0, 0);
  return toLocalInput(d, tz);
}

export function ReminderDialog({ open, onClose, reminder }: { open: boolean; onClose: () => void; reminder?: Reminder | null }) {
  const tz = useTimeZone();
  const invalidate = useInvalidate();
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const { register, handleSubmit, reset, watch, formState } = useForm<FormValues>({ resolver: zodResolver(FormSchema) });
  const repeat = watch('repeat');
  const customRule = watch('customRule');

  useEffect(() => {
    if (!open) return;
    setError(null);
    reset({
      title: reminder?.title ?? '',
      notes: reminder?.notes ?? '',
      startAt: reminder ? toLocalInput(reminder.startAt, tz) : defaultStart(tz),
      repeat: presetOf(reminder?.rrule),
      customRule: presetOf(reminder?.rrule) === 'custom' ? (reminder?.rrule ?? '') : '',
      priority: reminder?.priority ?? 'medium',
      inApp: reminder ? reminder.channels.includes('in_app') : true,
      browser: reminder ? reminder.channels.includes('browser') : true,
    });
  }, [open, reminder, reset, tz]);

  const save = async (v: FormValues) => {
    setSaving(true);
    setError(null);
    try {
      const body = ReminderInput.parse({
        title: v.title,
        notes: v.notes || null,
        startAt: fromLocalInput(v.startAt, tz),
        rrule: v.repeat === 'custom' ? v.customRule.trim() : v.repeat || null,
        priority: v.priority,
        channels: [...(v.inApp ? ['in_app' as const] : []), ...(v.browser ? ['browser' as const] : [])],
      });
      if (reminder) await api.put(`/reminders/${reminder.id}`, body);
      else await api.post('/reminders', body);
      invalidate(['reminders']);
      toast.success(reminder ? 'Reminder updated' : "Reminder set — I'll nudge you ⏰");
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  const ruleText = repeat === 'custom' ? (RRuleString.safeParse(customRule?.trim()).success ? describeRule(customRule.trim()) : null) : repeat ? describeRule(repeat) : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={reminder ? 'Edit reminder' : 'New reminder'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={saving} onClick={handleSubmit(save)}>
            <Check className="h-4 w-4" /> {reminder ? 'Save' : 'Set reminder'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit(save)} className="grid gap-4 sm:grid-cols-2">
        <Field label="Remind me to…" error={formState.errors.title?.message} className="sm:col-span-2">
          {(id) => <Input id={id} placeholder="Take my tablet" {...register('title')} />}
        </Field>
        <Field label={repeat ? 'First reminder' : 'When'} error={formState.errors.startAt?.message}>
          {(id) => <Input id={id} type="datetime-local" {...register('startAt')} />}
        </Field>
        <Field label="Repeat" hint={ruleText ? `Repeats ${ruleText}` : undefined}>
          {(id) => (
            <Select id={id} {...register('repeat')}>
              {REPEAT_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {repeat === 'custom' && (
          <Field label="Custom rule (RRULE)" error={formState.errors.customRule?.message} hint="e.g. FREQ=WEEKLY;BYDAY=SU or FREQ=MONTHLY;BYMONTHDAY=1" className="sm:col-span-2">
            {(id) => <Input id={id} placeholder="FREQ=WEEKLY;BYDAY=SU" {...register('customRule')} />}
          </Field>
        )}
        <Field label="Priority">
          {(id) => (
            <Select id={id} {...register('priority')}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
          )}
        </Field>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-xs font-semibold text-muted">Notify me</legend>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" {...register('inApp')} /> In the app
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" {...register('browser')} /> Browser notification
          </label>
          {formState.errors.browser && <p className="text-xs font-medium text-danger">{formState.errors.browser.message}</p>}
        </fieldset>
        <Field label="Notes" className="sm:col-span-2">
          {(id) => <Textarea id={id} placeholder="Optional details" className="min-h-16" {...register('notes')} />}
        </Field>
        <p className="text-xs text-muted sm:col-span-2">
          Reminders are scheduled on the server, so they fire even if this tab is closed. Browser pop-ups appear only while the app is open and notifications are allowed.
        </p>
        <div className="sm:col-span-2">
          <ErrorNote error={error} />
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
