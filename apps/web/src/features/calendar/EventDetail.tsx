import { useState } from 'react';
import { Clock, MapPin, Pencil, Repeat, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { describeRule, type CalendarEvent } from '@lp/shared';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtTime, localDate, useTimeZone } from '@/lib/dates';
import { useInvalidate } from '@/hooks/useMe';
import { Badge, Button, Modal } from '@/components/ui';
import { categoryColor, KIND_EMOJI } from './utils';

export function EventDetail({
  event,
  occurrence,
  onClose,
  onEdit,
}: {
  event: CalendarEvent | null;
  occurrence?: { start: string; end: string } | null;
  onClose: () => void;
  onEdit: (e: CalendarEvent) => void;
}) {
  const tz = useTimeZone();
  const invalidate = useInvalidate();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  if (!event) return null;
  const start = occurrence?.start ?? event.startAt;
  const end = occurrence?.end ?? event.endAt;

  const remove = async () => {
    setDeleting(true);
    try {
      await api.del(`/calendar/events/${event.id}`);
      invalidate(['events']);
      toast.success('Event deleted');
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDeleting(false);
      setConfirming(false);
    }
  };

  const when = event.allDay
    ? localDate(new Date(start), tz) === localDate(new Date(end), tz)
      ? `${fmtDate(localDate(new Date(start), tz))} · All day`
      : `${fmtDate(localDate(new Date(start), tz))} – ${fmtDate(localDate(new Date(end), tz))}`
    : localDate(new Date(start), tz) === localDate(new Date(end), tz)
      ? `${fmtDateTime(start, tz)} – ${fmtTime(end, tz)}`
      : `${fmtDateTime(start, tz)} – ${fmtDateTime(end, tz)}`;

  return (
    <Modal
      open={Boolean(event)}
      onClose={() => {
        setConfirming(false);
        onClose();
      }}
      title={`${KIND_EMOJI[event.kind] ?? ''} ${event.title}`.trim()}
      size={event.photos.length ? 'lg' : 'md'}
      footer={
        confirming ? (
          <>
            <span className="mr-auto self-center text-sm text-muted">{event.rrule ? 'Delete the whole series?' : 'Delete this event?'}</span>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Keep
            </Button>
            <Button variant="danger" loading={deleting} onClick={remove}>
              Delete
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={() => setConfirming(true)}>
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
            <Button onClick={() => onEdit(event)}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
          </>
        )
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Badge className="capitalize" tone="primary">
            {event.kind}
          </Badge>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold capitalize">
            <span className="h-2 w-2 rounded-full" style={{ background: categoryColor(event.category) }} />
            {event.category}
          </span>
        </div>
        <p className="flex items-center gap-2 text-sm">
          <Clock className="h-4 w-4 text-muted" /> {when}
        </p>
        {event.rrule && (
          <p className="flex items-center gap-2 text-sm">
            <Repeat className="h-4 w-4 text-muted" /> Repeats {describeRule(event.rrule)}
          </p>
        )}
        {event.location && (
          <p className="flex items-center gap-2 text-sm">
            <MapPin className="h-4 w-4 text-muted" /> {event.location}
          </p>
        )}
        {event.description && <p className="whitespace-pre-wrap rounded-xl bg-surface-2 p-3 text-sm">{event.description}</p>}
        {event.photos.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {event.photos.map((p) => (
              <figure key={p.id} className="overflow-hidden rounded-2xl border border-border bg-surface-2">
                <img src={p.url} alt={p.caption ?? 'Event photo'} className="max-h-80 w-full object-cover" loading="lazy" />
                {p.caption && <figcaption className="px-3 py-2 text-sm">{p.caption}</figcaption>}
              </figure>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
