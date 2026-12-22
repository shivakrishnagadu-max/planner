import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Check, ImagePlus, Repeat, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { CalendarEventInput, RRuleString, addDays, atLocalTime, suggestEvent, type CalendarEvent, type EventSuggestion, type Photo } from '@lp/shared';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, fromLocalInput, toLocalInput, useTimeZone } from '@/lib/dates';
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

/** `YYYY-MM-DDTHH:mm` + minutes, in wall-clock terms (no time-zone maths needed for a form). */
function plusMinutes(date: string, hhmm: string, minutes: number) {
  const total = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) + minutes;
  const day = addDays(date, Math.floor(total / 1440));
  const m = ((total % 1440) + 1440) % 1440;
  return `${day}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

type Suggestible = 'kind' | 'category' | 'when' | 'repeat';

export function EventDialog({
  open,
  onClose,
  event,
  defaultDate,
  defaults,
}: {
  open: boolean;
  onClose: () => void;
  event?: CalendarEvent | null;
  defaultDate: string;
  /** Pre-selected slot from the calendar grid (`YYYY-MM-DDTHH:mm`, or a date when allDay). */
  defaults?: { start: string; end: string; allDay?: boolean } | null;
}) {
  const tz = useTimeZone();
  const invalidate = useInvalidate();
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [pickPhotos, setPickPhotos] = useState(false);
  const [conflicts, setConflicts] = useState<Conflict[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // Fields the user set by hand are never overwritten by title suggestions.
  const touched = useRef<Set<Suggestible>>(new Set());
  const base = useRef<FormValues | null>(null);
  const [suggestion, setSuggestion] = useState<EventSuggestion>({});

  const form = useForm<FormValues>({ resolver: zodResolver(FormSchema) });
  const { register, handleSubmit, reset, watch, setValue, getValues, formState } = form;
  const allDay = watch('allDay');
  const repeat = watch('repeat');
  const title = watch('title');
  const touch = (f: Suggestible) => () => touched.current.add(f);
  const lastStart = useRef<string | null>(null);
  /**
   * Switching all-day changes the inputs between `date` and `datetime-local`; the browser clears a
   * value that doesn't fit the new type. The inputs are keyed on all-day so they remount, and the
   * form library then writes the stored value into the fresh input.
   */
  const setWhen = (isAllDay: boolean, start: string, end: string) => {
    setValue('allDay', isAllDay);
    setValue('start', start);
    setValue('end', end);
  };

  // Title → suggestions (new events only). Re-applied from the original defaults each time, so
  // deleting a word like "birthday" also undoes what it filled in.
  useEffect(() => {
    if (!open || event || !base.current) return;
    const t = setTimeout(() => {
      const sug = suggestEvent(title ?? '', { now: new Date(), timeZone: tz });
      setSuggestion(sug);
      const b = base.current!;
      if (!touched.current.has('kind')) setValue('kind', (sug.kind ?? b.kind) as FormValues['kind']);
      if (!touched.current.has('category')) setValue('category', (sug.category ?? b.category) as FormValues['category']);
      if (!touched.current.has('repeat')) {
        const rule = sug.rrule === undefined ? (b.repeat === 'custom' ? b.customRule : b.repeat) || null : sug.rrule;
        const preset = presetFor(rule);
        setValue('repeat', preset);
        setValue('customRule', preset === 'custom' ? (rule ?? '') : '');
      }
      // A slot picked on the calendar is a choice: only words like "5pm" or "for 2 hours" change it,
      // and taking those words out puts the picked slot back.
      if (!touched.current.has('when') && defaults && !sug.explicitWhen && !sug.allDay) setWhen(b.allDay, b.start, b.end);
      else if (!touched.current.has('when')) {
        const day = sug.date ?? b.start.slice(0, 10);
        const isAllDay = sug.allDay ?? b.allDay;
        let start = day;
        let end = day;
        if (!isAllDay) {
          const hhmm = sug.time ?? (b.allDay ? '09:00' : b.start.slice(11, 16));
          const baseMinutes = b.allDay ? 60 : Math.max(15, Math.round((Date.parse(`${b.end}:00Z`) - Date.parse(`${b.start}:00Z`)) / 60_000));
          start = `${day}T${hhmm}`;
          end = plusMinutes(day, hhmm, sug.durationMin ?? baseMinutes);
        }
        setWhen(isAllDay, start, end);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [title, open, event, defaults, tz, setValue]);

  useEffect(() => {
    if (!open) return;
    setConflicts(null);
    setError(null);
    setPickPhotos(false);
    touched.current = new Set();
    setSuggestion({});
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
      base.current = null;
    } else {
      const initial: FormValues = {
        title: '',
        description: '',
        location: '',
        kind: 'event',
        category: 'personal',
        allDay: defaults?.allDay ?? false,
        start: defaults?.start ?? `${defaultDate}T09:00`,
        end: defaults?.end ?? `${defaultDate}T10:00`,
        repeat: '',
        customRule: '',
      };
      base.current = initial;
      reset(initial);
      setPhotoIds([]);
    }
  }, [open, event, defaultDate, defaults, reset, tz]);

  const filled = [
    suggestion.kind && suggestion.kind !== 'event' && !touched.current.has('kind') ? suggestion.kind : null,
    suggestion.category && !touched.current.has('category') ? suggestion.category : null,
    !touched.current.has('when') && suggestion.allDay ? 'all day' : null,
    !touched.current.has('when') && suggestion.date ? fmtDate(suggestion.date, { weekday: 'short', day: 'numeric', month: 'short' }) : null,
    !touched.current.has('when') && suggestion.time && !suggestion.allDay
      ? new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(`2000-01-01T${suggestion.time}:00Z`))
      : null,
    !touched.current.has('repeat') && suggestion.rrule ? RECURRENCE_PRESETS.find((p) => p.value === suggestion.rrule)?.label.toLowerCase() ?? 'repeats' : null,
  ].filter((x): x is string => Boolean(x));

  const photos = useQuery({
    queryKey: qk.photos({ picker: true }),
    queryFn: () => api.get<Photo[]>('/photos?pageSize=60'),
    enabled: open && pickPhotos,
  });

  const toggleAllDay = (v: boolean) => {
    const s = getValues('start');
    const e = getValues('end');
    if (v) setWhen(true, s.slice(0, 10), e.slice(0, 10));
    else setWhen(false, `${s.slice(0, 10)}T09:00`, `${e.slice(0, 10)}T10:00`);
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
        <div className="sm:col-span-2">
          <Field label="Title" error={formState.errors.title?.message}>
            {(id) => <Input id={id} placeholder="Dentist tomorrow 5pm · Mom's birthday · Team standup 10am" autoComplete="off" {...register('title')} />}
          </Field>
          {!event && filled.length > 0 && (
            <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted" aria-live="polite">
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden />
              <span>Filled in from the title:</span>
              {filled.map((f) => (
                <span key={f} className="rounded-full bg-primary-soft px-2 py-0.5 font-semibold capitalize text-primary">
                  {f}
                </span>
              ))}
              {suggestion.cleanTitle && (
                <button
                  type="button"
                  onClick={() => {
                    // Keep everything that was filled in, just take the date/time words out of the title.
                    touched.current = new Set<Suggestible>(['kind', 'category', 'when', 'repeat']);
                    setValue('title', suggestion.cleanTitle!);
                  }}
                  className="cursor-pointer font-semibold text-primary underline-offset-2 hover:underline"
                >
                  Tidy title to “{suggestion.cleanTitle}”
                </button>
              )}
            </p>
          )}
        </div>
        <Field label="Type">
          {(id) => (
            <Select id={id} {...register('kind', { onChange: touch('kind') })}>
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
            <Select id={id} {...register('category', { onChange: touch('category') })}>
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
          <Switch
            checked={Boolean(allDay)}
            onChange={(v) => {
              touched.current.add('when');
              toggleAllDay(v);
            }}
            label="All-day event"
          />
        </div>
        <Field label="Starts" error={formState.errors.start?.message}>
          {(id) => (
            <Input
              key={allDay ? 'start-date' : 'start-time'}
              id={id}
              type={allDay ? 'date' : 'datetime-local'}
              {...register('start', {
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                  touched.current.add('when');
                  // Moving the start keeps the length of the event.
                  const prev = !allDay ? getValues('end') : null;
                  if (prev && e.target.value.length === 16 && lastStart.current) {
                    const len = (Date.parse(`${prev}:00Z`) - Date.parse(`${lastStart.current}:00Z`)) / 60_000;
                    if (len > 0) setValue('end', plusMinutes(e.target.value.slice(0, 10), e.target.value.slice(11, 16), len));
                  }
                  lastStart.current = e.target.value;
                },
              })}
              onFocus={(e) => (lastStart.current = e.target.value)}
            />
          )}
        </Field>
        <Field label="Ends" error={formState.errors.end?.message}>
          {(id) => <Input key={allDay ? 'end-date' : 'end-time'} id={id} type={allDay ? 'date' : 'datetime-local'} {...register('end', { onChange: touch('when') })} />}
        </Field>
        <Field label="Repeats">
          {(id) => (
            <Select id={id} {...register('repeat', { onChange: touch('repeat') })}>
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
