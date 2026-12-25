import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ImagePlus, UploadCloud, X } from 'lucide-react';
import { toast } from 'sonner';
import { MAX_PHOTOS_PER_DAY, type EventOccurrence, type Photo } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { addDays, fmtDate, fmtTime, localDate, useTimeZone, useToday } from '@/lib/dates';
import { useInvalidate, qk } from '@/hooks/useMe';
import { Button, ErrorNote, Field, Input, Modal, Select, Switch, Textarea } from '@/components/ui';
import { cn } from '@/lib/cn';
import { ACCEPT, PHOTO_CATEGORIES, validateImageFile } from './photoMeta';

/** Calendar events within ±7 days of a date, de-duplicated (recurring events appear once per id). */
function useNearbyEvents(date: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.events(addDays(date, -7), addDays(date, 7)),
    queryFn: () => api.get<EventOccurrence[]>(`/calendar/events${qs({ from: addDays(date, -7), to: addDays(date, 7) })}`),
    enabled: enabled && /^\d{4}-\d{2}-\d{2}$/.test(date),
    staleTime: 60_000,
  });
}

function EventSelect({ date, value, onChange, id }: { date: string; value: string; onChange: (v: string) => void; id: string }) {
  const tz = useTimeZone();
  const events = useNearbyEvents(date, true);
  const options = useMemo(() => {
    const seen = new Map<string, EventOccurrence>();
    for (const e of events.data ?? []) {
      // prefer the occurrence on/nearest the photo date
      if (!seen.has(e.id) || localDate(new Date(e.occurrenceStart), tz) === date) seen.set(e.id, e);
    }
    return [...seen.values()];
  }, [events.data, date, tz]);
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={events.isLoading}>
      <option value="">No event</option>
      {options.map((e) => (
        <option key={e.id} value={e.id}>
          {e.title} — {fmtDate(localDate(new Date(e.occurrenceStart), tz), { day: 'numeric', month: 'short' })}
          {!e.allDay ? ` ${fmtTime(e.occurrenceStart, tz)}` : ''}
        </option>
      ))}
    </Select>
  );
}

export function UploadDialog({ open, onClose, defaultDate }: { open: boolean; onClose: () => void; defaultDate?: string }) {
  const today = useToday();
  const invalidate = useInvalidate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [takenOn, setTakenOn] = useState(defaultDate ?? today);
  const [category, setCategory] = useState('other');
  const [pinned, setPinned] = useState(false);
  const [eventId, setEventId] = useState('');
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // How many photos that day already has (the limit is per journal day).
  const onDay = useQuery({
    queryKey: ['photos', 'count', takenOn],
    queryFn: () => api.get<Photo[]>(`/photos${qs({ from: takenOn, to: takenOn, pageSize: MAX_PHOTOS_PER_DAY + 1 })}`),
    enabled: open && Boolean(takenOn),
  });
  const used = onDay.data?.length ?? 0;
  const dayFull = used >= MAX_PHOTOS_PER_DAY;

  useEffect(() => {
    if (open) {
      setTakenOn(defaultDate ?? today);
      setError(null);
    } else {
      setFile(null);
      setCaption('');
      setCategory('other');
      setPinned(false);
      setEventId('');
      setFileError(null);
    }
  }, [open, defaultDate, today]);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pick = (f: File | undefined | null) => {
    if (!f) return;
    const err = validateImageFile(f);
    setFileError(err);
    setFile(err ? null : f);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    pick(e.dataTransfer.files?.[0]);
  };

  const submit = async () => {
    if (!file) return setFileError('Choose a photo first.');
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (caption.trim()) fd.append('caption', caption.trim());
      fd.append('takenOn', takenOn);
      fd.append('category', category);
      fd.append('pinned', String(pinned));
      if (eventId) fd.append('eventId', eventId);
      await api.upload<Photo>('/photos/upload', fd);
      invalidate(['photos'], ['events']);
      toast.success('Memory saved 📸');
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title="Add a memory"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} loading={busy} disabled={!file || dayFull}>
            <UploadCloud className="h-4 w-4" /> {busy ? 'Uploading…' : 'Save memory'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            'relative grid min-h-44 place-items-center overflow-hidden rounded-2xl border-2 border-dashed transition',
            dragging ? 'border-primary bg-primary-soft' : 'border-border bg-surface-2',
          )}
        >
          {preview ? (
            <>
              <img src={preview} alt="Selected photo preview" className="max-h-64 w-full object-contain" />
              <Button variant="outline" size="iconSm" className="absolute right-2 top-2" onClick={() => setFile(null)} aria-label="Remove selected photo" disabled={busy}>
                <X className="h-4 w-4" />
              </Button>
              {busy && (
                <div className="absolute inset-x-0 bottom-0 h-1.5 overflow-hidden bg-surface-2">
                  <div className="hero-gradient h-full w-1/3 animate-[lp-indeterminate_1.2s_ease-in-out_infinite]" />
                </div>
              )}
            </>
          ) : (
            <button type="button" onClick={() => inputRef.current?.click()} className="flex cursor-pointer flex-col items-center gap-2 p-6 text-center">
              <span className="hero-gradient grid h-14 w-14 place-items-center rounded-2xl text-white shadow-md">
                <ImagePlus className="h-7 w-7" />
              </span>
              <span className="font-display font-bold">Drop a photo here or click to browse</span>
              <span className="text-xs text-muted">JPEG, PNG, WebP or GIF · up to 15 MB · location data is removed</span>
            </button>
          )}
          <input ref={inputRef} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} aria-label="Choose photo" />
        </div>
        {fileError && (
          <p role="alert" className="text-sm font-medium text-danger">
            {fileError}
          </p>
        )}
        <Field label="Caption">{(id) => <Textarea id={id} value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={500} placeholder="What makes this moment special?" className="min-h-16" />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date" hint={onDay.isLoading ? undefined : dayFull ? undefined : `${used} of ${MAX_PHOTOS_PER_DAY} photos for this day`}>
            {(id) => <Input id={id} type="date" value={takenOn} max={addDays(today, 1)} onChange={(e) => setTakenOn(e.target.value)} />}
          </Field>
          <Field label="Category">
            {(id) => (
              <Select id={id} value={category} onChange={(e) => setCategory(e.target.value)}>
                {PHOTO_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.emoji} {c.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Link to a calendar event (optional)">{(id) => <EventSelect id={id} date={takenOn} value={eventId} onChange={setEventId} />}</Field>
        <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
          <span className="text-sm font-semibold">📌 Pin to favourites</span>
          <Switch checked={pinned} onChange={setPinned} label="Pin to favourites" />
        </div>
        {dayFull && (
          <p role="alert" className="rounded-xl bg-accent-2/15 px-3 py-2 text-sm font-medium">
            This day already has {MAX_PHOTOS_PER_DAY} photos, the most a day can hold. Remove one from that day, or pick another date.
          </p>
        )}
        <ErrorNote error={error} />
      </div>
      <style>{`@keyframes lp-indeterminate{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}`}</style>
    </Modal>
  );
}

export function EditPhotoDialog({ photo, onClose }: { photo: Photo | null; onClose: () => void }) {
  const invalidate = useInvalidate();
  const [caption, setCaption] = useState('');
  const [takenOn, setTakenOn] = useState('');
  const [category, setCategory] = useState('other');
  const [pinned, setPinned] = useState(false);
  const [eventId, setEventId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!photo) return;
    setCaption(photo.caption ?? '');
    setTakenOn(photo.takenOn);
    setCategory(photo.category);
    setPinned(photo.pinned);
    setEventId(photo.eventIds[0] ?? '');
    setError(null);
  }, [photo]);

  const save = async () => {
    if (!photo) return;
    setBusy(true);
    setError(null);
    try {
      await api.put<Photo>(`/photos/${photo.id}`, { caption: caption.trim() || null, takenOn, category, pinned, eventId: eventId || null });
      invalidate(['photos'], ['events']);
      toast.success('Memory updated');
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={Boolean(photo)}
      onClose={onClose}
      title="Edit memory"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy}>
            Save changes
          </Button>
        </>
      }
    >
      {photo && (
        <div className="flex flex-col gap-4">
          <img src={photo.thumbUrl} alt={photo.caption ?? 'Photo'} className="mx-auto max-h-44 rounded-xl object-cover" />
          <Field label="Caption">{(id) => <Textarea id={id} value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={500} className="min-h-16" />}</Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date">{(id) => <Input id={id} type="date" value={takenOn} onChange={(e) => setTakenOn(e.target.value)} />}</Field>
            <Field label="Category">
              {(id) => (
                <Select id={id} value={category} onChange={(e) => setCategory(e.target.value)}>
                  {PHOTO_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.emoji} {c.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          {takenOn && <Field label="Linked calendar event">{(id) => <EventSelect id={id} date={takenOn} value={eventId} onChange={setEventId} />}</Field>}
          <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
            <span className="text-sm font-semibold">📌 Pinned favourite</span>
            <Switch checked={pinned} onChange={setPinned} label="Pinned favourite" />
          </div>
          <ErrorNote error={error} />
        </div>
      )}
    </Modal>
  );
}
