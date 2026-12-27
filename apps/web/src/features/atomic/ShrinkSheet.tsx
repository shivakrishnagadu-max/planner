import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { motion, useReducedMotion } from 'framer-motion';
import { toast } from 'sonner';
import { tinySteps, type FocusTechnique, type Habit, type Task } from '@lp/shared';
import { api } from '@/lib/api';
import { useInvalidate } from '@/hooks/useMe';
import { Button, Input, Modal, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useFocus } from '../focus/FocusProvider';
import { VunePose } from './Vune';

export interface Shrinkable {
  kind: 'task' | 'habit';
  id: string;
  /** The full title, even when it is already shrunk. */
  full: string;
}
export const shrinkableTask = (t: Task): Shrinkable => ({
  kind: 'task',
  id: t.id,
  full: t.originalTitle ?? t.title,
});
export const shrinkableHabit = (h: Habit): Shrinkable => ({
  kind: 'habit',
  id: h.id,
  full: h.originalName ?? h.name,
});

const MAX_WAIT = 4000;
/** Suggestions already fetched this visit, so reopening the sheet doesn't use the AI allowance again. */
const fetched = new Map<string, string[]>();

/** Two ideas: from the server when it answers in time, otherwise the built-in ones. */
async function suggest(title: string): Promise<string[]> {
  const known = fetched.get(title);
  if (known) return known;
  if (!navigator.onLine) return tinySteps(title);
  const asked = api.post<{ steps: string[] }>('/tiny-steps', { title }).then((r) => {
    fetched.set(title, r.steps);
    return r.steps;
  });
  const late = new Promise<string[]>((resolve) => setTimeout(() => resolve(tinySteps(title)), MAX_WAIT));
  return Promise.race([asked.catch(() => tinySteps(title)), late]);
}

/** "Just start tiny": swap a task or habit for its first two minutes. Mount it only while it is open. */
export function ShrinkSheet({ item, onClose }: { item: Shrinkable; onClose: () => void }) {
  const invalidate = useInvalidate();
  const navigate = useNavigate();
  const focus = useFocus();
  const reduce = useReducedMotion();
  const { full } = item;
  const [ideas, setIdeas] = useState<string[] | null>(null);
  /** null until they type or pick, so late ideas never replace their words. */
  const [own, setOwn] = useState<string | null>(null);
  const [technique, setTechnique] = useState<FocusTechnique>('candle');
  const [busy, setBusy] = useState(false);
  const step = own ?? ideas?.[0] ?? '';

  useEffect(() => {
    let open = true;
    void suggest(full).then((s) => open && setIdeas(s));
    return () => {
      open = false;
    };
  }, [full]);

  const save = async (startNow: boolean) => {
    const title = step.trim();
    if (!title) return;
    setBusy(true);
    try {
      await api.post(`/${item.kind}s/${item.id}/shrink`, { step: title });
      invalidate(['tasks'], ['habits'], ['reminders']);
      onClose();
      if (startNow) {
        focus.start({
          taskId: item.kind === 'task' ? item.id : null,
          taskTitle: title,
          technique,
          minutes: 2,
          ticking: false,
        });
        navigate('/focus');
      } else toast('Tiny step saved. That’s all today needs.');
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Just start tiny">
      <div className="grid gap-3">
        <div className="-mt-2 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted">Inspired by Atomic Habits · Starting is the hardest part.</p>
            <p className="mt-3 break-words text-sm">
              For: <b>{full}</b>
            </p>
          </div>
          <motion.span
            className="shrink-0"
            animate={reduce ? undefined : { y: [-3, 4, -3], rotate: [-1.5, 1.5, -1.5] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
          >
            <VunePose pose="clipboard" size={104} />
          </motion.span>
        </div>
        <div className="grid gap-3" aria-busy={!ideas}>
          {ideas
            ? ideas.map((i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={step === i}
                  onClick={() => setOwn(i)}
                  className={cn(
                    'min-h-12 cursor-pointer rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition',
                    step === i ? 'border-primary bg-primary-soft' : 'border-border hover:border-primary/50',
                  )}
                >
                  {i}
                </button>
              ))
            : [0, 1].map((i) => <Skeleton key={i} className="h-12" />)}
        </div>
        <label className="text-sm font-semibold" htmlFor="tiny-step">
          Or write your own
        </label>
        <Input
          id="tiny-step"
          className="-mt-1.5"
          maxLength={120}
          value={step}
          onChange={(e) => setOwn(e.target.value)}
          placeholder={ideas ? undefined : 'Thinking of two small steps…'}
        />
        <Button size="lg" loading={busy} disabled={!step.trim()} onClick={() => void save(false)}>
          Use this 2-min step
        </Button>
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-surface-2 p-2">
          <Button variant="soft" className="basis-full" disabled={!step.trim() || busy} onClick={() => void save(true)}>
            Start 2-min timer now
          </Button>
          {(['candle', 'hourglass'] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={technique === t}
              onClick={() => setTechnique(t)}
              className={cn(
                'min-h-10 flex-1 cursor-pointer rounded-xl border px-3 text-xs font-semibold',
                technique === t ? 'border-primary bg-surface' : 'border-transparent text-muted',
              )}
            >
              {t === 'candle' ? '🕯️ Candle' : '⏳ Hourglass'}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
