/**
 * Focus zone: pick a task, pick a technique, focus. The timer runs in FocusProvider (app shell),
 * so this page is just the setup, the focus screen and the "done" screen.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Bell, BellOff, Check, Expand, Flame, Flower2, Hourglass, Pause, Play, SkipForward, SlidersHorizontal, Sprout, Square, Star, Sunset, Target, Timer, Volume2, VolumeX } from 'lucide-react';
import { toast } from 'sonner';
import { addDays, type FocusDay, type FocusDaySummary, type FocusTechnique, type Task } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate } from '@/hooks/useMe';
import { fmtDate, useTimeZone, useToday } from '@/lib/dates';
import { Button, Card, CardHeader, PageHeader, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { fmtClock, useFocus } from './FocusProvider';
import { Scene } from './FocusVisuals';
import { TECHNIQUES, technique } from './techniques';
import { useFinishTask } from '../atomic/taskActions';

const LAST_KEY = 'lp-focus-last';
function loadLast(): { technique: FocusTechnique; minutes: number; ticking: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null');
    if (v && TECHNIQUES.some((t) => t.id === v.technique)) return v;
  } catch {
    /* ignore */
  }
  return { technique: 'pomodoro', minutes: 25, ticking: false };
}

const TECHNIQUE_ICONS = { pomodoro: Timer, candle: Flame, hourglass: Hourglass, plant: Sprout, sunset: Sunset } as const;
function TechniqueIcon({ id, className = 'h-5 w-5' }: { id: FocusTechnique; className?: string }) {
  const Icon = TECHNIQUE_ICONS[id];
  return <Icon className={className} strokeWidth={1.75} aria-hidden />;
}

// ---------------------------------------------------------------- setup
function Setup() {
  const f = useFocus();
  const [params, setParams] = useSearchParams();
  const last = useMemo(loadLast, []);
  const [taskId, setTaskId] = useState<string>(params.get('task') ?? 'none');
  const [tech, setTech] = useState<FocusTechnique>(last.technique);
  const [minutes, setMinutes] = useState(last.minutes);
  const [ticking, setTicking] = useState(last.ticking);
  const [controlsOpen, setControlsOpen] = useState(false);
  const controlsRef = useRef<HTMLDivElement>(null);
  const t = technique(tech);

  const tasks = useQuery({
    queryKey: qk.tasks({ status: 'pending', scope: 'focus' }),
    queryFn: () => api.get<Task[]>(`/tasks${qs({ status: 'pending', pageSize: 200 })}`),
  });
  const list = useMemo(() => {
    const all = tasks.data ?? [];
    return [...all.filter((x) => x.isTopPriority), ...all.filter((x) => !x.isTopPriority)];
  }, [tasks.data]);
  const picked = list.find((x) => x.id === taskId) ?? null;

  useEffect(() => {
    const p = params.get('task');
    if (p) setTaskId(p);
  }, [params]);
  // Each technique has its own lengths; keep the choice valid.
  useEffect(() => {
    if (!t.durations.includes(minutes)) setMinutes(t.defaultMinutes);
  }, [t, minutes]);

  useEffect(() => {
    if (!controlsOpen) return;
    const onDown = (e: PointerEvent) => { if (!controlsRef.current?.contains(e.target as Node)) setControlsOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setControlsOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [controlsOpen]);

  const start = () => {
    try {
      localStorage.setItem(LAST_KEY, JSON.stringify({ technique: tech, minutes, ticking }));
    } catch {
      /* ignore */
    }
    if (f.notifyPermission === 'default') void f.askNotifications();
    f.start({ taskId: picked?.id ?? null, taskTitle: picked?.title ?? null, technique: tech, minutes, ticking });
    if (params.get('task')) {
      const next = new URLSearchParams(params);
      next.delete('task');
      setParams(next, { replace: true });
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:items-start">
      <Card>
        <CardHeader title="1 · Pick a task" icon={<Target className="h-5 w-5" />} />
        {tasks.isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-11" />
            ))}
          </div>
        ) : (
          <ul className="scroll-thin max-h-[22rem] space-y-1.5 overflow-y-auto pr-1" role="radiogroup" aria-label="Task to focus on">
            {list.map((x) => (
              <li key={x.id}>
                <button
                  role="radio"
                  aria-checked={taskId === x.id}
                  onClick={() => setTaskId(x.id)}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold transition',
                    taskId === x.id ? 'border-primary bg-primary-soft' : 'border-border hover:bg-surface-2',
                  )}
                >
                  <span className={cn('grid h-4 w-4 shrink-0 place-items-center rounded-full border-2', taskId === x.id ? 'border-primary' : 'border-border')}>
                    {taskId === x.id && <span className="h-2 w-2 rounded-full bg-primary" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{x.title}</span>
                  {x.isTopPriority && <Star className="h-4 w-4 shrink-0 fill-accent-2 text-accent-2" aria-label="must-do" />}
                </button>
              </li>
            ))}
            <li>
              <button
                role="radio"
                aria-checked={taskId === 'none'}
                onClick={() => setTaskId('none')}
                className={cn('w-full cursor-pointer rounded-xl border border-dashed px-3 py-2.5 text-left text-sm text-muted transition', taskId === 'none' ? 'border-primary text-text' : 'border-border hover:bg-surface-2')}
              >
                No task — just focus
              </button>
            </li>
          </ul>
        )}
        {!tasks.isLoading && !list.length && (
          <p className="mt-2 text-xs text-muted">
            No open tasks. <Link to="/plan/tasks?new=1" className="font-semibold text-primary hover:underline">Add one</Link>, or just focus.
          </p>
        )}
      </Card>

      <Card>
        <CardHeader title="2 · Pick a technique" icon={<TechniqueIcon id={t.id} />} />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5" role="radiogroup" aria-label="Focus technique">
          {TECHNIQUES.map((x) => (
            <button
              key={x.id}
              role="radio"
              aria-checked={tech === x.id}
              onClick={() => setTech(x.id)}
              className={cn('flex cursor-pointer flex-col items-center rounded-2xl border p-2 text-center transition active:scale-[0.98]', tech === x.id ? 'border-primary bg-primary-soft shadow-[var(--shadow-soft)]' : 'border-border hover:bg-surface-2')}
            >
              <Scene technique={x.id} progress={x.id === 'plant' ? 0.7 : x.id === 'sunset' ? 0.55 : 0.35} kind="focus" status="idle" size={76} />
              <span className="mt-1 text-sm font-bold">{x.name}</span>
              <span className="text-[11px] leading-tight text-muted">{x.forWho.replace(/^For /, '')}</span>
            </button>
          ))}
        </div>

        <div className="mt-4 rounded-2xl border border-border p-3" style={{ background: 'var(--bg-tint, var(--primary-soft))' }}>
          <p className="text-sm">{t.blurb}</p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Length">
            {t.durations.map((m) => (
              <button
                key={m}
                role="radio"
                aria-checked={minutes === m}
                onClick={() => setMinutes(m)}
                className={cn('cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold tabular-nums transition active:scale-[0.98]', minutes === m ? 'border-primary bg-primary text-on-primary' : 'border-border hover:bg-surface-2')}
              >
                {m} min
              </button>
            ))}
            <span className="text-xs tabular-nums text-muted">· {t.rhythm(minutes)}</span>
          </div>
        </div>

        <div className="relative mt-4 flex items-stretch gap-2" ref={controlsRef}>
          <Button size="lg" className="min-w-0 flex-1 text-base" onClick={start}>
            <Play className="h-5 w-5" strokeWidth={1.75} /> Start {t.name.toLowerCase()}
            {picked ? ` · ${picked.title}` : ''}
          </Button>
          <button type="button" onClick={() => setControlsOpen(!controlsOpen)} aria-label="Focus controls" aria-haspopup="dialog" aria-expanded={controlsOpen} className="grid w-12 shrink-0 cursor-pointer place-items-center rounded-xl border border-border transition hover:bg-surface-2 active:scale-[0.98]">
            <SlidersHorizontal className="h-5 w-5" strokeWidth={1.75} />
          </button>
          {controlsOpen && (
            <div role="dialog" aria-label="Focus controls" className="absolute bottom-full right-0 z-20 mb-2 flex w-72 max-w-[calc(100vw-3rem)] flex-col items-start gap-2 rounded-2xl border border-border bg-surface p-3 text-xs shadow-[var(--shadow-soft)]">
          <button onClick={() => f.setSound(!f.sound)} aria-pressed={f.sound} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 py-1.5 font-semibold hover:bg-surface-2">
            {f.sound ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />} Sounds {f.sound ? 'on' : 'off'}
          </button>
          {t.canTick && (
            <button onClick={() => setTicking(!ticking)} aria-pressed={ticking} className={cn('cursor-pointer rounded-full border px-3 py-1.5 font-semibold', ticking ? 'border-primary bg-primary-soft' : 'border-border hover:bg-surface-2')}>
              Soft ticking {ticking ? 'on' : 'off'}
            </button>
          )}
          {f.notifyPermission === 'granted' ? (
            <span className="inline-flex items-center gap-1.5 text-muted">
              <Bell className="h-3.5 w-3.5" /> Notifications on, even in another tab
            </span>
          ) : f.notifyPermission === 'denied' ? (
            <span className="inline-flex items-center gap-1.5 text-muted">
              <BellOff className="h-3.5 w-3.5" /> Notifications are blocked in this browser; sounds and on-screen alerts still work
            </span>
          ) : f.notifyPermission === 'default' ? (
            <button onClick={() => void f.askNotifications()} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 py-1.5 font-semibold hover:bg-surface-2">
              <Bell className="h-3.5 w-3.5" /> Allow notifications
            </button>
          ) : null}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- focusing
function Focusing() {
  const f = useFocus();
  const run = f.run!;
  const t = technique(run.technique);
  const phase = f.phase!;
  const [confirmEnd, setConfirmEnd] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const roundsTotal = run.phases.filter((p) => p.kind === 'focus').length;
  const roundsDone = run.phases.slice(0, run.index).filter((p) => p.kind === 'focus').length;
  const focusedSoFar = Math.floor((run.focusDoneMs + (phase.kind === 'focus' ? f.elapsedMs : 0)) / 60_000);
  const paused = run.status === 'paused';

  // Space pauses/resumes (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.code !== 'Space' || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName) || document.querySelector('[role=dialog]')) return;
      e.preventDefault();
      if (paused) f.resume();
      else f.pause();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, f]);

  const dark = run.technique === 'candle' || (run.technique === 'sunset' && (f.progress > 0.6 || phase.kind === 'break'));
  return (
    <div
      ref={panel}
      className="relative overflow-hidden rounded-3xl border border-border p-5 text-center shadow-sm sm:p-8"
      style={{ background: run.technique === 'candle' ? 'radial-gradient(circle at 50% 30%, #3a2a1a, #120d0a 75%)' : 'linear-gradient(160deg, var(--primary-soft), var(--surface))', color: dark ? '#fdf6ec' : undefined }}
    >
      <div className="absolute right-3 top-3 flex gap-1">
        <button onClick={() => f.setSound(!f.sound)} aria-label={f.sound ? 'Mute sounds' : 'Turn sounds on'} className="grid h-9 w-9 cursor-pointer place-items-center rounded-full hover:bg-black/10">
          {f.sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        </button>
        {t.canTick && (
          <button onClick={() => f.setTicking(!run.ticking)} aria-pressed={run.ticking} aria-label="Soft ticking" className={cn('h-9 cursor-pointer rounded-full px-2.5 text-xs font-semibold hover:bg-black/10', run.ticking && 'underline')}>
            tick
          </button>
        )}
        {document.fullscreenEnabled && (
          <button
            onClick={() => (document.fullscreenElement ? void document.exitFullscreen() : void panel.current?.requestFullscreen())}
            aria-label="Full screen"
            className="grid h-9 w-9 cursor-pointer place-items-center rounded-full hover:bg-black/10"
          >
            <Expand className="h-4 w-4" />
          </button>
        )}
      </div>

      <p className="text-xs font-bold uppercase tracking-widest opacity-70">
        {t.name} · {phase.label}
      </p>
      {run.taskTitle && <h2 className="mx-auto mt-1 max-w-xl font-display text-xl font-bold sm:text-2xl">{run.taskTitle}</h2>}

      <div className="mx-auto my-3 grid place-items-center">
        <Scene technique={run.technique} progress={f.progress} kind={phase.kind} status={run.status} round={run.technique === 'pomodoro' ? { done: roundsDone, total: roundsTotal } : undefined} size={280} />
      </div>

      <p className={cn('font-display text-6xl font-extrabold tabular-nums sm:text-7xl', paused && 'opacity-50')} aria-live="off">
        {fmtClock(f.remainingMs)}
      </p>
      <p className="mt-1 text-sm tabular-nums opacity-70">
        {paused ? 'Paused — press Space or Resume' : phase.kind === 'break' ? 'Break: step away from the screen' : `${focusedSoFar} min focused so far`}
      </p>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {paused ? (
          <Button size="lg" onClick={f.resume}>
            <Play className="h-5 w-5" /> Resume
          </Button>
        ) : (
          <Button size="lg" variant="outline" onClick={f.pause}>
            <Pause className="h-5 w-5" /> Pause
          </Button>
        )}
        {phase.kind === 'break' && (
          <Button size="lg" variant="outline" onClick={f.skipBreak}>
            <SkipForward className="h-5 w-5" /> {run.index === run.phases.length - 1 ? 'Finish' : 'Skip break'}
          </Button>
        )}
        {confirmEnd ? (
          <span className="flex flex-wrap items-center justify-center gap-2 rounded-2xl bg-black/10 px-3 py-2 text-sm">
            End now with {focusedSoFar} min focused{run.technique === 'plant' && phase.kind === 'focus' ? ' (the plant will wilt)' : ''}?
            <Button size="sm" variant="danger" onClick={f.end}>
              End
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmEnd(false)}>
              Keep going
            </Button>
          </span>
        ) : (
          <Button size="lg" variant="ghost" onClick={() => setConfirmEnd(true)}>
            <Square className="h-4 w-4" /> End
          </Button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- done
function Done() {
  const f = useFocus();
  const run = f.run!;
  const t = technique(run.technique);
  const invalidate = useInvalidate();
  const { finish, refresh } = useFinishTask();
  const [taskDone, setTaskDone] = useState(false);
  const minutes = run.focusedMinutes ?? 0;
  const completed = run.outcome === 'completed';
  const lastPhase = run.phases[run.index]!;

  const finishTask = async () => {
    if (!run.taskId) return;
    try {
      const saved = await finish(run.taskId);
      refresh();
      setTaskDone(true);
      if (!saved.isShrunk) toast.success(`Done: “${run.taskTitle}”`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const headline = completed
    ? t.doneLine(minutes)
    : minutes < 1
      ? run.technique === 'plant'
        ? 'Stopped before the seed sprouted.'
        : 'Stopped within the first minute.'
      : run.technique === 'plant'
      ? `The plant wilted after ${minutes} min. It happens; a shorter one might fit better next time.`
      : `Ended early, with ${minutes} min of focus.`;

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-3xl border border-border p-6 text-center shadow-sm sm:p-8" style={{ background: 'linear-gradient(160deg, var(--primary-soft), var(--surface))' }}>
      <p className="text-xs font-bold uppercase tracking-widest text-muted">
        {t.name} · {completed ? 'complete' : 'ended'}
      </p>
      <div className="mx-auto my-2 grid place-items-center">
        <Scene technique={run.technique} progress={completed ? 1 : f.progress} kind={completed && run.technique !== 'sunset' ? 'focus' : lastPhase.kind} status="done" outcome={run.outcome} size={220} />
      </div>
      <h2 className="mx-auto max-w-lg font-display text-2xl font-bold">{headline}</h2>
      {run.taskTitle && <p className="mt-1 text-sm text-muted">on “{run.taskTitle}”</p>}
      <p className="mt-2 text-xs text-muted">
        {run.saved === 'saving' && 'Saving…'}
        {run.saved === 'yes' && 'Saved to today’s focus.'}
        {run.saved === 'skipped' && 'Under a minute, so nothing was saved.'}
        {run.saved === 'failed' && 'This session could not be saved.'}
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {run.taskId && !taskDone && (
          <Button size="lg" variant="soft" onClick={finishTask}>
            <Check className="h-5 w-5" /> Mark “{run.taskTitle}” done
          </Button>
        )}
        <Button size="lg" onClick={f.again}>
          <Play className="h-5 w-5" /> {run.technique === 'hourglass' ? 'Flip it again' : run.technique === 'plant' ? 'Grow another' : run.technique === 'candle' ? 'Light another' : 'Go again'}
        </Button>
        <Button size="lg" variant="ghost" onClick={f.dismiss}>
          Back to the focus zone
        </Button>
      </div>
    </motion.div>
  );
}

// ---------------------------------------------------------------- today
function TodayFocus() {
  const today = useToday();
  const tz = useTimeZone();
  const day = useQuery({ queryKey: ['focus', 'day', today], queryFn: () => api.get<FocusDay>(`/focus${qs({ date: today })}`) });
  const from = addDays(today, -6);
  const week = useQuery({ queryKey: ['focus', 'days', from, today], queryFn: () => api.get<FocusDaySummary[]>(`/focus/days${qs({ from, to: today })}`) });
  const byDate = new Map((week.data ?? []).map((d) => [d.date, d]));
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: tz });

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Today's focus" icon={<Target className="h-5 w-5" />} subtitle={day.data ? `${day.data.focusedMinutes} min · ${day.data.sessions.length} session${day.data.sessions.length === 1 ? '' : 's'}` : undefined} />
        {day.isLoading ? (
          <Skeleton className="h-16" />
        ) : !day.data?.sessions.length ? (
          <p className="text-sm text-muted">Nothing yet today. Your sessions show up here when they end.</p>
        ) : (
          <ul className="space-y-1.5">
            {day.data.sessions.map((s) => (
              <li key={s.id} className="flex items-center gap-2.5 rounded-xl bg-surface-2 px-3 py-2 text-sm">
                <TechniqueIcon id={s.technique} className="h-4 w-4 shrink-0 text-muted" />
                <span className="min-w-0 flex-1 truncate font-semibold">{s.taskTitle ?? 'Just focus'}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted">{time(s.startedAt)}</span>
                <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums', s.completed ? 'bg-success/15 text-success' : 'bg-surface text-muted')}>
                  {s.focusedMinutes} min{s.completed ? ' ✓' : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <CardHeader title="Plants this week" icon={<Sprout className="h-5 w-5" strokeWidth={1.75} />} subtitle="One fully grown plant session a day builds the habit" />
        <div className="grid grid-cols-7 gap-1.5 text-center">
          {days.map((d) => {
            const s = byDate.get(d);
            const n = s?.plants ?? 0;
            return (
              <div key={d} className={cn('rounded-xl py-2', d === today ? 'bg-primary-soft' : 'bg-surface-2')} aria-label={`${fmtDate(d, { weekday: 'long' })}: ${n} plant${n === 1 ? '' : 's'}, ${s?.focusedMinutes ?? 0} min focused`}>
                <p className="grid place-items-center leading-none" aria-hidden>
                  {n === 0 ? <Sprout className="h-5 w-5 text-muted opacity-50" strokeWidth={1.75} /> : <Flower2 className="h-5 w-5 text-primary" strokeWidth={1.75} />}
                </p>
                <p className={cn('mt-1 text-[10px] font-semibold tabular-nums', n === 0 && 'opacity-40')}>{n ? `×${n}` : '—'}</p>
                <p className="text-[10px] text-muted">{fmtDate(d, { weekday: 'narrow' })}</p>
                <p className="text-[10px] tabular-nums text-muted">{s?.focusedMinutes ? `${s.focusedMinutes}m` : ''}</p>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

export default function FocusPage() {
  const f = useFocus();
  const state = !f.run ? 'setup' : f.run.status === 'done' ? 'done' : 'focusing';
  return (
    <div className="space-y-5">
      <PageHeader title="Focus zone" icon={<Target className="h-6 w-6" />} subtitle="One task, one technique, nothing else" />
      {state === 'setup' && <Setup />}
      {state === 'focusing' && <Focusing />}
      {state === 'done' && <Done />}
      {state !== 'focusing' && <TodayFocus />}
    </div>
  );
}
