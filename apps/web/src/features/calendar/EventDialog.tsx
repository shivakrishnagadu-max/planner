import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Check, ImagePlus, Repeat } from 'lucide-react';
import { toast } from 'sonner';
import { CalendarEventInput, RRuleString, atLocalTime, type CalendarEvent, type Photo } from '@lp/shared';
import { api } from '@/lib/api';
import { fmtDateTime, fromLocalInput, toLocalInput, useTimeZone } from '@/lib/dates';
import { qk, useInvalidate } from '@/hooks/useMe';
import { Button, ErrorNote, Field, Input, Modal, Select, Switch, Textarea } from '@/components/ui';
import { cn } from '@/lib/cn';
import { CATEGORIES, KINDS, RECURRENCE_PRESETS, presetFor } from './utils';

const FormSchema = z
  .object({
    title: z.string().trim().min(1, 'Give your event a title').max(200),
    description: z.string().max(4000),
    location: z.string().max(300),
    kind: z.enum(KINDS),
    category: z.enum(CATEGORIES),
    allDay: z.boolean(),
    start: z.string().min(1, 'Pick a start'),
    end: z.string().min(1, 'Pick an end'),
    repeat: z.string(),
    customRule: z.string(),
  })
  .refine((v) => v.repeat !== 'custom' || RRuleString.safeParse(v.customRule).success, { message: 'Enter a valid rule, e.g. FREQ=WEEKLY;BYDAY=MO', path: ['customRule'] })
  .refine((v) => v.end >= v.start, { message: 'End must be after start', path: ['end'] });
type FormValues = z.infer<typeof FormSchema>;

interface Conflict {
  id: string;
  title: string;
  start: string;
  end: string;
}

export function EventDialog({ open, onClose, event, defaultDate }: { open: boolean; onClose: () => void; event?: CalendarEvent | null; defaultDate: string }) {
  const tz = useTimeZone();
  const invalidate = useInvalidate();
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [pickPhotos, setPickPhotos] = useState(false);
  const [conflicts, setConflicts] = useState<Conflict[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const form = useForm<FormValues>({ resolver: zodResolver(FormSchema) });
  const { register, handleSubmit, reset, watch, setValue, formState } = form;
  const allDay = watch('allDay');
  const repeat = watch('repeat');

  useEffect(() => {
    if (!open) return;
    setConflicts(null);
    setError(null);
    setPickPhotos(false);
    if (event) {
      reset({
        title: event.title,
        description: event.description ?? '',
        location: event.location ?? '',
        kind: event.kind,
        category: (CATEGORIES as readonly string[]).includes(event.category) ? (event.category as FormValues['category']) : 'other',
        allDay: event.allDay,
        start: event.allDay ? toLocalInput(event.startAt, tz).slice(0, 10) : toLocalInput(event.startAt, tz),
        end: event.allDay ? toLocalInput(event.endAt, tz).slice(0, 10) : toLocalInput(event.endAt, tz),
        repeat: presetFor(event.rrule),
        customRule: presetFor(event.rrule) === 'custom' ? (event.rrule ?? '') : '',
      });
      setPhotoIds(event.photos.map((p) => p.id));
    } else {
      reset({
        title: '',
        description: '',
        location: '',
        kind: 'event',
        category: 'personal',
        allDay: false,
        start: `${defaultDate}T09:00`,
        end: `${defaultDate}T10:00`,
        repeat: '',
        customRule: '',
      });
      setPhotoIds([]);
    }
  }, [open, event, defaultDate, reset, tz]);

  const photos = useQuery({
    queryKey: qk.photos({ picker: true }),
    queryFn: () => api.get<Photo[]>('/photos?pageSize=60'),
    enabled: open && pickPhotos,
  });

  const toggleAllDay = (v: boolean) => {
    const s = watch('start');
    const e = watch('end');
    setValue('allDay', v);
    if (v) {
      setValue('start', s.slice(0, 10));
      setValue('end', e.slice(0, 10));
    } else {
      setValue('start', `${s.slice(0, 10)}T09:00`);
      setValue('end', `${e.slice(0, 10)}T10:00`);
    }
  };

  const buildInput = (v: FormValues) => {
    const rrule = v.repeat === 'custom' ? v.customRule.trim() : v.repeat || null;
    const startAt = v.allDay ? atLocalTime(v.start.slice(0, 10), '00:00', tz).toISOString() : fromLocalInput(v.start, tz);
    const endAt = v.allDay ? atLocalTime(v.end.slice(0, 10), '23:59', tz).toISOString() : fromLocalInput(v.end, tz);
    return CalendarEventInput.parse({
      title: v.title,
      description: v.description || null,
      location: v.location || null,
      kind: v.kind,
      category: v.category,
      allDay: v.allDay,
      startAt,
      endAt,
      rrule,
      photoIds,
    });
  };

  const save = async (v: FormValues, force = false) => {
    setError(null);
    setSaving(true);
    try {
      const input = buildInput(v);
      if (!input.allDay && !force) {
        const found = await api.post<Conflict[]>('/calendar/conflicts', { startAt: input.startAt, endAt: input.endAt, rrule: input.rrule ?? null, ...(event ? { excludeId: event.id } : {}) });
        if (found.length) {
          setConflicts(found);
          return;
        }
      }
      if (event) await api.put(`/calendar/events/${event.id}`, input);
      else await api.post('/calendar/events', input);
      invalidate(['events'], ['photos']);
      toast.success(event ? 'Event updated' : 'Event added to your calendar 🎉');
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
      title={event ? 'Edit event' : 'New event'}
      size="lg"
      footer={
        conflicts ? (
          <>
            <Button variant="outline" onClick={() => setConflicts(null)}>
              Change time
            </Button>
            <Button variant="danger" loading={saving} onClick={handleSubmit((v) => save(v, true))}>
              Save anyway
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button loading={saving} onClick={handleSubmit((v) => save(v))}>
              <Check className="h-4 w-4" /> {event ? 'Save changes' : 'Add event'}
            </Button>
          </>
        )
      }
    >
      <form onSubmit={handleSubmit((v) => save(v))} className="grid gap-4 sm:grid-cols-2">
        {event?.rrule && (
          <div className="flex items-center gap-2 rounded-xl bg-primary-soft px-3 py-2 text-sm text-primary sm:col-span-2">
            <Repeat className="h-4 w-4 shrink-0" /> This is a repeating event — changes apply to the whole series.
          </div>
        )}
        {conflicts && (
          <div role="alert" className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm sm:col-span-2">
            <p className="flex items-center gap-2 font-semibold text-warning">
              <AlertTriangle className="h-4 w-4" /> This overlaps with:
            </p>
            <ul className="mt-1 list-disc pl-6 text-text">
              {conflicts.map((c) => (
                <li key={`${c.id}${c.start}`}>
                  {c.title} — {fmtDateTime(c.start, tz)}
                </li>
              ))}
            </ul>
          </div>
        )}
        <Field label="Title" error={formState.errors.title?.message} className="sm:col-span-2">
          {(id) => <Input id={id} placeholder="Coffee with Sam" {...register('title')} />}
        </Field>
        <Field label="Type">
          {(id) => (
            <Select id={id} {...register('kind')}>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {k[0]!.toUpperCase() + k.slice(1)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Category">
          {(id) => (
            <Select id={id} {...register('category')}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c[0]!.toUpperCase() + c.slice(1)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 sm:col-span-2">
          <span className="text-sm font-semibold">All-day</span>
          <Switch checked={Boolean(allDay)} onChange={toggleAllDay} label="All-day event" />
        </div>
        <Field label="Starts" error={formState.errors.start?.message}>
          {(id) => <Input id={id} type={allDay ? 'date' : 'datetime-local'} {...register('start')} />}
        </Field>
        <Field label="Ends" error={formState.errors.end?.message}>
          {(id) => <Input id={id} type={allDay ? 'date' : 'datetime-local'} {...register('end')} />}
        </Field>
        <Field label="Repeats">
          {(id) => (
            <Select id={id} {...register('repeat')}>
              {RECURRENCE_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Location">{(id) => <Input id={id} placeholder="Optional" {...register('location')} />}</Field>
        {repeat === 'custom' && (
          <Field label="Custom rule (RRULE)" error={formState.errors.customRule?.message} hint="e.g. FREQ=WEEKLY;INTERVAL=2;BYDAY=SA" className="sm:col-span-2">
            {(id) => <Input id={id} placeholder="FREQ=WEEKLY;BYDAY=MO,WE" {...register('customRule')} />}
          </Field>
        )}
        <Field label="Description" className="sm:col-span-2">
          {(id) => <Textarea id={id} placeholder="Notes, agenda, what to bring…" {...register('description')} />}
        </Field>

        <div className="sm:col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold text-muted">Photos & memories {photoIds.length > 0 && `(${photoIds.length} attached)`}</p>
            <Button type="button" variant="soft" size="sm" onClick={() => setPickPhotos((p) => !p)}>
              <ImagePlus className="h-4 w-4" /> {pickPhotos ? 'Done' : 'Attach photos'}
            </Button>
          </div>
          {!pickPhotos && event && event.photos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {event.photos
                .filter((p) => photoIds.includes(p.id))
                .map((p) => (
                  <img key={p.id} src={p.thumbUrl} alt={p.caption ?? 'Attached photo'} className="h-14 w-14 rounded-lg object-cover" />
                ))}
            </div>
          )}
          {pickPhotos && (
            <div className="scroll-thin grid max-h-56 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6">
              {photos.isLoading && <p className="col-span-full text-sm text-muted">Loading your photos…</p>}
              {photos.data?.length === 0 && <p className="col-span-full text-sm text-muted">No photos yet — upload some in Memories & Photos.</p>}
              {photos.data?.map((p) => {
                const on = photoIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    aria-label={p.caption ?? `Photo from ${p.takenOn}`}
                    onClick={() => setPhotoIds((ids) => (on ? ids.filter((x) => x !== p.id) : [...ids, p.id]))}
                    className={cn('relative aspect-square cursor-pointer overflow-hidden rounded-lg ring-offset-2 ring-offset-bg transition', on && 'ring-3 ring-primary')}
                  >
                    <img src={p.thumbUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                    {on && (
                      <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-primary text-on-primary">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="sm:col-span-2">
          <ErrorNote error={error} />
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
