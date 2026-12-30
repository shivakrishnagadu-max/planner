/**
 * The focus timer engine. It lives in the app shell, so a session keeps running (and chiming)
 * while you move around the app, and it survives a reload: the run is kept in localStorage and
 * all timing is computed from timestamps, never from counting ticks.
 *
 * Background tabs throttle repeating timers heavily, so besides the 250 ms display tick there is a
 * one-shot timeout aimed at the next cue or phase end. That keeps sounds and notifications on time.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { FocusTechnique } from '@lp/shared';
import { api } from '@/lib/api';
import { useMe } from '@/hooks/useMe';
import { play, unlock } from './sounds';
import { plannedFocus, technique, type Phase } from './techniques';

const MIN = 60_000;

export interface FocusRun {
  id: string;
  taskId: string | null;
  taskTitle: string | null;
  technique: FocusTechnique;
  minutes: number;
  phases: Phase[];
  index: number;
  startedAt: string;
  /** Epoch ms when the current phase started. */
  phaseStart: number;
  pausedAt: number | null;
  /** Paused time inside the current phase. */
  pausedMs: number;
  /** Focus time from finished focus phases. */
  focusDoneMs: number;
  /** Cues already fired in the current phase. */
  fired: number[];
  status: 'running' | 'paused' | 'done';
  outcome: 'completed' | 'ended' | null;
  focusedMinutes: number | null;
  saved: 'no' | 'saving' | 'yes' | 'skipped' | 'failed';
  ticking: boolean;
}

export interface StartOptions {
  taskId: string | null;
  taskTitle: string | null;
  technique: FocusTechnique;
  minutes: number;
  ticking: boolean;
}

interface FocusApi {
  run: FocusRun | null;
  now: number;
  phase: Phase | null;
  elapsedMs: number;
  remainingMs: number;
  /** 0..1 through the current phase. */
  progress: number;
  sound: boolean;
  setSound: (on: boolean) => void;
  setTicking: (on: boolean) => void;
  notifyPermission: NotificationPermission | 'unsupported';
  askNotifications: () => Promise<void>;
  start: (o: StartOptions) => void;
  pause: () => void;
  resume: () => void;
  skipBreak: () => void;
  end: () => void;
  dismiss: () => void;
  again: () => void;
}

const Ctx = createContext<FocusApi | null>(null);
export function useFocus() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useFocus outside FocusProvider');
  return v;
}

const elapsedOf = (r: FocusRun, now: number) => Math.max(0, (r.pausedAt ?? now) - r.phaseStart - r.pausedMs);

/** Advance the run to `now`: fire due cues, finish phases. Pure, so it's easy to reason about. */
export function step(run: FocusRun, now: number) {
  if (run.status !== 'running') return { run, events: [] as { sound: Parameters<typeof play>[0]; message?: string }[] };
  const tech = technique(run.technique);
  const r: FocusRun = { ...run, fired: [...run.fired] };
  const events: { sound: Parameters<typeof play>[0]; message?: string }[] = [];
  for (let guard = 0; guard < 50; guard++) {
    const p = r.phases[r.index]!;
    const dur = p.minutes * MIN;
    const el = now - r.phaseStart - r.pausedMs;
    tech.cues(p, r.index, r.phases).forEach((c, ci) => {
      if (!r.fired.includes(ci) && el >= c.atMs && c.atMs < dur) {
        r.fired.push(ci);
        events.push(c);
      }
    });
    if (el < dur) break;
    events.push(tech.endOf(p, r.index, r.phases));
    if (p.kind === 'focus') r.focusDoneMs += dur;
    if (r.index === r.phases.length - 1) {
      r.status = 'done';
      r.outcome = 'completed';
      r.focusedMinutes = Math.round(r.focusDoneMs / MIN);
      break;
    }
    r.phaseStart = r.phaseStart + r.pausedMs + dur;
    r.pausedMs = 0;
    r.fired = [];
    r.index += 1;
  }
  return { run: r, events };
}

/** Ms until the next cue or phase end (for the background-safe timeout). */
function nextDue(run: FocusRun, now: number) {
  const p = run.phases[run.index]!;
  const el = elapsedOf(run, now);
  const points = [p.minutes * MIN, ...technique(run.technique).cues(p, run.index, run.phases).filter((_, i) => !run.fired.includes(i)).map((c) => c.atMs)].filter((t) => t > el);
  return Math.max(0, Math.min(...points) - el);
}

const PREFS_KEY = 'lp-focus-prefs';
function loadSound() {
  try {
    return localStorage.getItem(PREFS_KEY) !== 'muted';
  } catch {
    return true;
  }
}

export function FocusProvider({ children }: { children: ReactNode }) {
  const userId = useMe().data?.profile.id;
  const key = userId ? `lp-focus-run-${userId}` : null;
  const qc = useQueryClient();
  const [run, setRun] = useState<FocusRun | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [sound, setSoundState] = useState(loadSound);
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(() => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission));
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const lastTick = useRef(-1);

  // Load the saved run for this user. Track which key has loaded: the save
  // effect below must not run before that, or its initial null run deletes
  // the saved session (the shell now mounts this provider only after /me
  // loads, so key is already set on first render).
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  useEffect(() => {
    if (!key) return;
    try {
      const raw = localStorage.getItem(key);
      setRun(raw ? (JSON.parse(raw) as FocusRun) : null);
    } catch {
      setRun(null);
    }
    setLoadedKey(key);
  }, [key]);
  // Keep it saved.
  useEffect(() => {
    if (!key || loadedKey !== key) return;
    try {
      if (run) localStorage.setItem(key, JSON.stringify(run));
      else localStorage.removeItem(key);
    } catch {
      /* private mode: the run just won't survive a reload */
    }
  }, [key, loadedKey, run]);

  const announce = useCallback((events: { sound: Parameters<typeof play>[0]; message?: string }[]) => {
    if (!events.length) return;
    // After a long sleep several things may be due at once: only the latest one is worth hearing.
    const last = events[events.length - 1]!;
    if (soundRef.current) play(last.sound);
    const msg = [...events].reverse().find((e) => e.message)?.message;
    if (!msg) return;
    toast(msg, { icon: '🎯', duration: 8000 });
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.visibilityState === 'hidden') {
      try {
        new Notification('Focus zone', { body: msg, tag: 'lp-focus', icon: '/favicon.svg' });
      } catch {
        /* some browsers only allow notifications from a service worker */
      }
    }
  }, []);

  // Side effects (sounds, toasts) stay out of state updaters, which React may run twice.
  const runRef = useRef(run);
  runRef.current = run;
  const advance = useCallback(() => {
    const t = Date.now();
    setNow(t);
    const r = runRef.current;
    if (!r || r.status !== 'running') return;
    // Optional soft tick, once a second, during focus.
    if (r.ticking && soundRef.current && r.phases[r.index]!.kind === 'focus') {
      const sec = Math.floor(elapsedOf(r, t) / 1000);
      if (sec !== lastTick.current) {
        lastTick.current = sec;
        play('tick');
      }
    }
    const { run: next, events } = step(r, t);
    if (events.length || next.status !== r.status) {
      runRef.current = next;
      setRun(next);
    }
    announce(events);
  }, [announce]);

  // Display tick + a precise one-shot timeout for the next cue/phase end.
  useEffect(() => {
    if (run?.status !== 'running') return;
    const iv = window.setInterval(advance, 250);
    const to = window.setTimeout(advance, nextDue(run, Date.now()) + 30);
    return () => {
      window.clearInterval(iv);
      window.clearTimeout(to);
    };
  }, [run, advance]);

  // Catch up straight away when the tab comes back.
  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && advance();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [advance]);

  // Save the session once it's done (only real focus time; under a minute is not worth a record).
  useEffect(() => {
    if (!run || run.status !== 'done' || run.saved !== 'no') return;
    const minutes = run.focusedMinutes ?? 0;
    if (minutes < 1) {
      setRun({ ...run, saved: 'skipped' });
      return;
    }
    setRun({ ...run, saved: 'saving' });
    api
      .post('/focus/sessions', {
        taskId: run.taskId,
        technique: run.technique,
        plannedMinutes: plannedFocus(run.phases),
        focusedMinutes: Math.min(minutes, plannedFocus(run.phases)),
        completed: run.outcome === 'completed',
        startedAt: run.startedAt,
      })
      .then(() => {
        setRun((r) => (r && r.id === run.id ? { ...r, saved: 'yes' } : r));
        void qc.invalidateQueries({ queryKey: ['focus'] });
      })
      .catch((e) => {
        setRun((r) => (r && r.id === run.id ? { ...r, saved: 'failed' } : r));
        toast.error(`Couldn't save the session: ${(e as Error).message}`);
      });
  }, [run, qc]);

  // Countdown in the tab title while focusing.
  const phase = run ? (run.phases[run.index] ?? null) : null;
  // A completed session shows its finished picture; one ended early stays frozen where it stopped.
  const elapsedMs = run && phase ? (run.status === 'done' && run.outcome === 'completed' ? phase.minutes * MIN : elapsedOf(run, now)) : 0;
  const remainingMs = phase ? Math.max(0, phase.minutes * MIN - elapsedMs) : 0;
  useEffect(() => {
    const base = 'Dayvune';
    if (!run || run.status === 'done' || !phase) {
      document.title = base;
      return;
    }
    document.title = `${fmtClock(remainingMs)} ${run.status === 'paused' ? '⏸' : technique(run.technique).emoji} · ${phase.kind === 'focus' ? 'Focus' : 'Break'}`;
  }, [run, phase, remainingMs]);
  useEffect(() => () => void (document.title = 'Dayvune'), []);

  const value = useMemo<FocusApi>(
    () => ({
      run,
      now,
      phase,
      elapsedMs,
      remainingMs,
      progress: phase ? Math.min(1, elapsedMs / (phase.minutes * MIN)) : 0,
      sound,
      setSound: (on) => {
        setSoundState(on);
        try {
          localStorage.setItem(PREFS_KEY, on ? 'on' : 'muted');
        } catch {
          /* ignore */
        }
        if (on) unlock();
      },
      setTicking: (on) => setRun((r) => (r ? { ...r, ticking: on } : r)),
      notifyPermission: perm,
      askNotifications: async () => {
        if (typeof Notification === 'undefined') return;
        setPerm(await Notification.requestPermission());
      },
      start: (o) => {
        unlock();
        const tech = technique(o.technique);
        const t = Date.now();
        if (soundRef.current) play(o.technique === 'candle' ? 'bowl' : 'start');
        setRun({
          id: crypto.randomUUID(),
          taskId: o.taskId,
          taskTitle: o.taskTitle,
          technique: o.technique,
          minutes: o.minutes,
          phases: tech.plan(o.minutes),
          index: 0,
          startedAt: new Date(t).toISOString(),
          phaseStart: t,
          pausedAt: null,
          pausedMs: 0,
          focusDoneMs: 0,
          fired: [],
          status: 'running',
          outcome: null,
          focusedMinutes: null,
          saved: 'no',
          ticking: o.ticking && tech.canTick,
        });
        setNow(t);
      },
      pause: () => setRun((r) => (r && r.status === 'running' ? { ...r, status: 'paused', pausedAt: Date.now() } : r)),
      resume: () => {
        unlock();
        setRun((r) => (r && r.status === 'paused' && r.pausedAt ? { ...r, status: 'running', pausedMs: r.pausedMs + (Date.now() - r.pausedAt), pausedAt: null } : r));
      },
      skipBreak: () =>
        setRun((r) => {
          if (!r || r.phases[r.index]?.kind !== 'break') return r;
          const t = Date.now();
          if (r.index === r.phases.length - 1) return { ...r, status: 'done', outcome: 'completed', pausedAt: null, focusedMinutes: Math.round(r.focusDoneMs / MIN) };
          if (soundRef.current) play('chime');
          return { ...r, index: r.index + 1, phaseStart: t, pausedMs: 0, pausedAt: r.status === 'paused' ? t : null, fired: [] };
        }),
      end: () =>
        setRun((r) => {
          if (!r || r.status === 'done') return r;
          const t = Date.now();
          const p = r.phases[r.index]!;
          const current = p.kind === 'focus' ? Math.min(elapsedOf(r, t), p.minutes * MIN) : 0;
          const focusLeft = r.phases.slice(r.index).some((x) => x.kind === 'focus');
          const completed = !focusLeft; // ended during the last break: all the focus was done
          if (!completed && soundRef.current && r.technique === 'plant') play('wilt');
          return { ...r, status: 'done', outcome: completed ? 'completed' : 'ended', pausedAt: r.pausedAt ?? t, focusedMinutes: Math.floor((r.focusDoneMs + current) / MIN) };
        }),
      dismiss: () => setRun(null),
      again: () => {
        if (run) value.start({ taskId: run.taskId, taskTitle: run.taskTitle, technique: run.technique, minutes: run.minutes, ticking: run.ticking });
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, now, phase, elapsedMs, remainingMs, sound, perm],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const fmtClock = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
};

/** A small "focusing" pill on every other page while a session runs. */
export function FocusPill() {
  const f = useContext(Ctx);
  const { pathname } = useLocation();
  if (!f?.run || f.run.status === 'done' || pathname.startsWith('/focus')) return null;
  const t = technique(f.run.technique);
  return (
    <Link
      to="/focus"
      className="no-print fixed bottom-24 left-4 z-40 flex max-w-[70vw] items-center gap-2 rounded-full border border-border bg-surface px-3 py-2 text-sm font-semibold shadow-lg backdrop-blur-xl lg:bottom-8 lg:left-[17rem]"
      style={{ background: 'linear-gradient(var(--surface), var(--surface)), var(--bg)' }}
      aria-label={`Back to the focus zone: ${fmtClock(f.remainingMs)} left`}
    >
      <span aria-hidden>{f.run.status === 'paused' ? '⏸️' : t.emoji}</span>
      <span className="tabular-nums" style={{ color: t.accent }}>
        {fmtClock(f.remainingMs)}
      </span>
      <span className="truncate text-muted">{f.phase?.kind === 'break' ? 'Break' : (f.run.taskTitle ?? 'Focusing')}</span>
    </Link>
  );
}
