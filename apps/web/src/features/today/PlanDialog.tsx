import { useEffect, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CalendarPlus, Lightbulb, Trash2, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import type { PlanProposal } from '@lp/shared';
import { api } from '@/lib/api';
import { useInvalidate } from '@/hooks/useMe';
import { fmtDate, fmtDuration, fmtTime, useTimeZone } from '@/lib/dates';
import { Badge, Button, ErrorNote, Modal, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { IdeaThumb, useAddIdeaToTasks } from '@/features/saved/IdeaParts';

/** Plan My Day: a proposed schedule for the day's tasks around fixed events. Nothing is saved until approved. */
export function PlanDialog({ date, open, onClose }: { date: string; open: boolean; onClose: () => void }) {
  const tz = useTimeZone();
  const invalidate = useInvalidate();
  const [items, setItems] = useState<PlanProposal['items']>([]);
  const plan = useMutation({
    mutationFn: () => api.post<PlanProposal>('/assistant/plan-day', { date }),
    onSuccess: (p) => setItems(p.items),
  });
  const apply = useMutation({
    mutationFn: () => api.post<{ saved: number }>('/assistant/plan-day/apply', { date, items: items.map(({ taskId, start, end }) => ({ taskId, start, end })) }),
    onSuccess: (r) => {
      toast.success(`Scheduled ${r.saved} task${r.saved === 1 ? '' : 's'} — have a great day! ☀️`);
      invalidate(['tasks'], ['events']);
      onClose();
    },
    onError: (e) => toast.error((e as Error).message),
  });
  // Adding a saved idea makes it a task for this day; re-plan so it gets a slot.
  const addIdea = useAddIdeaToTasks(() => plan.mutate());
  useEffect(() => {
    if (open) plan.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, date]);

  const p = plan.data;
  const merged = useMemo(
    () =>
      [
        ...(p?.fixed ?? []).map((f) => ({ ...f, type: f.kind as 'event' | 'reminder', id: `${f.kind}${f.start}${f.title}` })),
        ...items.map((i) => ({ title: i.title, start: i.start, end: i.end, type: 'task' as const, id: i.taskId })),
      ].sort((a, b) => a.start.localeCompare(b.start)),
    [p, items],
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={`Plan My Day · ${fmtDate(date, { weekday: 'long', day: 'numeric', month: 'short' })}`}
      footer={
        <>
          <Button variant="outline" onClick={() => plan.mutate()} loading={plan.isPending}>
            <Wand2 className="h-4 w-4" /> Re-plan
          </Button>
          <Button variant="gradient" onClick={() => apply.mutate()} disabled={!items.length} loading={apply.isPending}>
            Approve & save schedule
          </Button>
        </>
      }
    >
      {plan.isPending && (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
        </div>
      )}
      <ErrorNote error={plan.error} />
      {p && !plan.isPending && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone="primary">{p.generator === 'ai' ? 'AI-ordered' : 'Smart scheduler'}</Badge>
            <span className="text-muted">Free time left: {fmtDuration(p.freeMinutes)}</span>
          </div>
          {p.notes && <p className="rounded-xl bg-primary-soft px-3 py-2 text-sm">{p.notes}</p>}
          <p className="text-xs text-muted">This is a proposal. Your calendar events stay exactly as they are — only tasks get a time slot, and only after you approve.</p>
          <ol className="relative space-y-2 border-l-2 border-border pl-4">
            {merged.map((m) => (
              <li key={m.id} className="relative">
                <span className={cn('absolute -left-[23px] top-3 h-3 w-3 rounded-full ring-4 ring-bg', m.type === 'task' ? 'bg-primary' : m.type === 'event' ? 'bg-c2' : 'bg-c3')} />
                <div className={cn('flex items-center gap-3 rounded-xl px-3 py-2.5', m.type === 'task' ? 'border border-primary/30 bg-primary-soft' : 'bg-surface-2')}>
                  <span className="stat w-28 shrink-0 text-xs font-semibold text-muted">
                    {fmtTime(m.start, tz)}
                    {m.type !== 'reminder' && ` – ${fmtTime(m.end, tz)}`}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{m.title}</span>
                  <Badge tone={m.type === 'task' ? 'primary' : 'default'}>{m.type === 'task' ? 'new slot' : m.type}</Badge>
                  {m.type === 'task' && (
                    <Button variant="ghost" size="iconSm" aria-label={`Remove ${m.title} from plan`} onClick={() => setItems((xs) => xs.filter((x) => x.taskId !== m.id))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {p.ideas.length > 0 && (
            <div className="rounded-2xl border border-dashed border-primary/40 p-3">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                <Lightbulb className="h-4 w-4 text-primary" /> From your saved list — want to try one?
              </p>
              <ul className="space-y-2">
                {p.ideas.map((i) => (
                  <li key={i.id} className="flex items-center gap-3">
                    <IdeaThumb item={i} className="h-10 w-10 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{i.title}</p>
                      <p className="truncate text-xs text-muted">
                        {i.reason === 'for_day' ? `You saved it for this day${i.tryAt ? ` · ${i.tryAt}` : ''}` : 'Saved to try'}
                        {i.note ? ` · ${i.note}` : ''}
                      </p>
                    </div>
                    <Button size="sm" variant="soft" loading={addIdea.isPending && addIdea.variables?.id === i.id} onClick={() => addIdea.mutate({ id: i.id, date })}>
                      <CalendarPlus className="h-3.5 w-3.5" /> Add
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {p.unscheduled.length > 0 && (
            <div>
              <p className="mb-1 text-sm font-semibold">Didn't fit today</p>
              <ul className="space-y-1 text-sm text-muted">
                {p.unscheduled.map((u) => (
                  <li key={u.taskId}>• {u.title} — {u.reason}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
