/** What every task card shares: finish (with the calm "started" ending), the ··· menu, and the shrink pill. */
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import type { Task } from '@lp/shared';
import { api } from '@/lib/api';
import { useInvalidate } from '@/hooks/useMe';
import { Button } from '@/components/ui';
import { celebrateVune } from '@/components/VuneCelebration';
import { cn } from '@/lib/cn';
import { useFocus } from '../focus/FocusProvider';
import { celebrate } from './local';

const TWO_DAYS = 2 * 86_400_000;
/** Offered, never pushed: after two moves to a later day, or two days past its time. */
export const wantsShrink = (t: Task) => t.status === 'pending' && !t.isShrunk && (t.rolloverCount >= 2 || (!!t.dueAt && Date.now() - Date.parse(t.dueAt) > TWO_DAYS));

export function useFinishTask() {
  const invalidate = useInvalidate();
  const focus = useFocus();
  const navigate = useNavigate();
  const refresh = () => invalidate(['tasks'], ['reminders'], ['goals'], ['diary']);

  const keepGoing = async (id: string) => {
    try {
      const full = await api.post<Task>(`/tasks/${id}/restore`);
      refresh();
      focus.start({
        taskId: id,
        taskTitle: full.title,
        technique: 'candle',
        minutes: 10,
        ticking: false,
      });
      navigate('/focus');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  /** Complete a task. Finishing a 2-minute step celebrates the start and asks: stop, or keep going? */
  const finish = async (id: string): Promise<Task> => {
    const done = await api.put<Task>(`/tasks/${id}`, { status: 'completed' });
    celebrateVune('Done!');
    if (done.isShrunk) {
      celebrate('started', 'Started = half done.');
      toast.custom(
        (t) => (
          <div className="w-[min(92vw,356px)] rounded-2xl border border-border bg-bg p-4 font-sans text-sm text-text shadow-xl">
            <p className="font-semibold">You started. Stop here as a win, or keep going?</p>
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="outline" className="min-h-10 flex-1" onClick={() => toast.dismiss(t)}>
                Done for today
              </Button>
              <Button
                size="sm"
                className="min-h-10 flex-1"
                onClick={() => {
                  toast.dismiss(t);
                  void keepGoing(id);
                }}
              >
                Keep going (+10m)
              </Button>
            </div>
          </div>
        ),
        { id: `started-${id}`, duration: Infinity },
      );
    }
    return done;
  };
  return { finish, refresh };
}

export function TaskMenu({ task, onShrink }: { task: Task; onShrink: () => void }) {
  const { refresh } = useFinishTask();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const run = async (f: () => Promise<unknown>, said?: string) => {
    try {
      await f();
      refresh();
      if (said) toast(said);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const tomorrow = () => {
    // Same time of day, on tomorrow's date.
    const was = new Date(task.scheduledStart ?? task.dueAt ?? Date.now());
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(was.getHours(), was.getMinutes(), 0, 0);
    return api.put(`/tasks/${task.id}`, {
      dueAt: d.toISOString(),
      ...(task.scheduledStart ? { scheduledStart: null } : {}),
    });
  };
  const item = (label: string, f: () => void) => (
    <button
      role="menuitem"
      type="button"
      className="block min-h-11 w-full cursor-pointer rounded-xl px-3 text-left text-sm font-medium hover:bg-surface-2"
      onClick={() => {
        setOpen(false);
        f();
      }}
    >
      {label}
    </button>
  );
  return (
    <span
      className={cn('relative shrink-0', open && 'z-40')}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More for “${task.title}”`}
        onClick={() => setOpen((v) => !v)}
        className="cursor-pointer rounded-lg p-1 text-muted hover:text-primary"
      >
        <MoreHorizontal className="h-5 w-5" />
      </button>
      {open && (
        <>
          <button type="button" tabIndex={-1} aria-hidden className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute right-0 top-9 z-40 w-52 rounded-2xl border border-border bg-bg p-1.5 shadow-xl">
            {item('Make it smaller', onShrink)}
            {task.isShrunk && item('Bring back the full task', () => void run(() => api.post(`/tasks/${task.id}/restore`)))}
            {item('Focus on this', () => navigate(`/focus?task=${task.id}`))}
            {item('Move to tomorrow', () => void run(tomorrow, 'Moved to tomorrow.'))}
          </div>
        </>
      )}
    </span>
  );
}

export const ShrinkPill = ({ onClick, className }: { onClick: () => void; className?: string }) => (
  <button
    type="button"
    onClick={onClick}
    className={cn('min-h-9 cursor-pointer rounded-full bg-[#F3E8FF] px-3.5 text-left text-xs font-semibold text-[#5B21B6] hover:bg-[#E9D8FD]', className)}
  >
    Too big today? Shrink to 2 mins
  </button>
);

export const FullTask = ({ task }: { task: Task }) => (task.isShrunk ? <p className="truncate text-xs text-muted">Full task: {task.originalTitle}</p> : null);
