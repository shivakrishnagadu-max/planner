import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Reorder, motion } from 'framer-motion';
import {
  Bell, BookHeart, CalendarDays, Check, CheckSquare, Droplets, Eye, EyeOff, GripVertical, Images, LayoutGrid, Moon, Pill, Quote, Repeat, Sparkles, Star, Sun, Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import type { DashboardData, DashboardLayout, ThemeId, WidgetId } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate, useMe, useUpdatePreferences } from '@/hooks/useMe';
import { fmtDate, fmtDateTime, fmtDuration, fmtTime, greeting, useTimeZone, useToday } from '@/lib/dates';
import { toWallClock } from '@lp/shared';
import { Badge, Button, Card, CardHeader, EmptyState, PRIORITY_TONE, ProgressBar, ProgressRing, Skeleton } from '@/components/ui';
import { ThemeArt } from '@/themes/ThemeArt';
import { useUi } from '@/lib/store';
import { cn } from '@/lib/cn';

const LABELS: Record<WidgetId, string> = {
  greeting: 'Greeting', quote: 'Daily quote', priorities: 'Top 3 priorities', events: "Today's events", reminders: 'Upcoming reminders',
  tasks: 'Task progress', water: 'Water', sleep: 'Sleep', medicines: 'Medicines', habits: 'Habits', memories: 'Pinned memories', diary: 'Recent diary', quickActions: 'Quick actions',
};
const WIDE: WidgetId[] = ['greeting', 'memories'];

function useDashboardActions() {
  const invalidate = useInvalidate();
  const run = async (fn: () => Promise<unknown>, msg: string, ...keys: string[][]) => {
    try {
      await fn();
      invalidate(...keys);
      toast.success(msg);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return run;
}

function Widget({ id, d }: { id: WidgetId; d: DashboardData }) {
  const tz = useTimeZone();
  const me = useMe();
  const run = useDashboardActions();
  const navigate = useNavigate();
  const { setAssistantOpen } = useUi();
  const theme = (me.data?.preferences.theme ?? 'balloons') as ThemeId;

  switch (id) {
    case 'greeting': {
      const hour = toWallClock(new Date(), tz).hour;
      return (
        <div className="card hero-gradient relative min-h-44 overflow-hidden p-6 text-white">
          <ThemeArt theme={theme} className="pointer-events-none absolute -right-6 bottom-0 h-40 w-[26rem] max-w-[70%] opacity-90" />
          <div className="relative max-w-[60%] [text-shadow:0_1px_3px_rgba(0,0,0,.25)]">
            <p className="text-sm font-semibold opacity-95">{fmtDate(d.date)}</p>
            <h1 className="mt-1 text-3xl font-extrabold sm:text-4xl">
              {greeting(hour)}, {me.data?.profile.displayName?.split(' ')[0] ?? 'friend'}!
            </h1>
            <p className="mt-2 text-sm opacity-95">
              {d.events.length} event{d.events.length === 1 ? '' : 's'} today · {d.taskProgress.pendingAll} pending task{d.taskProgress.pendingAll === 1 ? '' : 's'} · {Math.round((d.water.totalMl / d.water.goalMl) * 100)}% hydrated
            </p>
          </div>
        </div>
      );
    }
    case 'quote':
      return (
        <Card className="flex h-full flex-col justify-center">
          <Quote className="h-6 w-6 text-accent" />
          <p className="mt-2 font-display text-lg font-semibold leading-snug">“{d.quote.text}”</p>
          <p className="mt-2 text-sm text-muted">— {d.quote.author}</p>
        </Card>
      );
    case 'priorities':
      return (
        <Card className="h-full">
          <CardHeader title="Top priorities" icon={<Star className="h-4 w-4" />} action={<Link to="/tasks" className="text-xs font-semibold text-primary">All tasks</Link>} />
          {d.topTasks.length === 0 ? (
            <EmptyState icon={<Star className="h-6 w-6" />} title="Nothing pressing" text="Add a task and star it as a top priority." />
          ) : (
            <ul className="space-y-2">
              {d.topTasks.map((t, i) => (
                <li key={t.id} className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
                  <span className="stat grid h-7 w-7 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary">{i + 1}</span>
                  <span className={cn('min-w-0 flex-1 truncate text-sm font-semibold', t.status === 'completed' && 'text-muted line-through')}>{t.title}</span>
                  <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge>
                  <button
                    aria-label={t.status === 'completed' ? 'Mark pending' : 'Mark done'}
                    onClick={() => run(() => api.put(`/tasks/${t.id}`, { status: t.status === 'completed' ? 'pending' : 'completed' }), t.status === 'completed' ? 'Back on the list' : 'Nice work! ✅', ['tasks'])}
                    className={cn('grid h-7 w-7 cursor-pointer place-items-center rounded-full border-2', t.status === 'completed' ? 'border-success bg-success text-white' : 'border-border hover:border-success')}
                  >
                    <Check className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      );
    case 'events':
      return (
        <Card className="h-full">
          <CardHeader title="Today's calendar" icon={<CalendarDays className="h-4 w-4" />} action={<Link to="/calendar" className="text-xs font-semibold text-primary">Calendar</Link>} />
          {d.events.length === 0 ? (
            <EmptyState icon={<CalendarDays className="h-6 w-6" />} title="A clear day" text="No events today — perfect for focus." />
          ) : (
            <ul className="space-y-2">
              {d.events.slice(0, 6).map((e) => (
                <li key={`${e.id}${e.occurrenceStart}`} className="flex items-center gap-3">
                  <span className="stat w-16 shrink-0 text-xs font-semibold text-muted">{e.allDay ? 'All day' : fmtTime(e.occurrenceStart, tz)}</span>
                  <span className="h-8 w-1 rounded-full bg-c1" />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{e.title}</span>
                  {e.photos[0] && <img src={e.photos[0].thumbUrl} alt="" className="h-8 w-8 rounded-lg object-cover" loading="lazy" />}
                </li>
              ))}
            </ul>
          )}
        </Card>
      );
    case 'reminders':
      return (
        <Card className="h-full">
          <CardHeader title="Upcoming reminders" icon={<Bell className="h-4 w-4" />} action={<Link to="/reminders" className="text-xs font-semibold text-primary">Manage</Link>} />
          {d.reminders.length === 0 ? (
            <EmptyState icon={<Bell className="h-6 w-6" />} title="No reminders" text="Ask the assistant: “Remind me to call Mom at 6 PM”." />
          ) : (
            <ul className="space-y-2">
              {d.reminders.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2">
                  <span className="min-w-0 truncate text-sm font-semibold">{r.medicineId ? '💊 ' : ''}{r.title}</span>
                  <span className="shrink-0 text-xs text-muted">{fmtDateTime(r.snoozedUntil ?? r.nextFireAt!, tz)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      );
    case 'tasks': {
      const pct = d.taskProgress.total ? d.taskProgress.completed / d.taskProgress.total : 0;
      return (
        <Card className="flex h-full items-center gap-5">
          <ProgressRing value={pct} size={110} color="var(--c2)">
            <span className="stat text-2xl font-bold">{Math.round(pct * 100)}%</span>
          </ProgressRing>
          <div>
            <p className="flex items-center gap-1.5 text-sm font-semibold text-muted"><CheckSquare className="h-4 w-4" /> Today's tasks</p>
            <p className="stat mt-1 text-3xl font-bold">
              {d.taskProgress.completed}<span className="text-lg text-muted">/{d.taskProgress.total}</span>
            </p>
            <p className="text-xs text-muted">
              {pct === 1 && d.taskProgress.total ? 'Everything due today is done 🎉' : 'Due or scheduled today'}
              {d.taskProgress.pendingAll > 0 && ` · ${d.taskProgress.pendingAll} pending overall`}
            </p>
          </div>
        </Card>
      );
    }
    case 'water': {
      const pct = d.water.totalMl / d.water.goalMl;
      return (
        <Card className="h-full">
          <CardHeader title="Water" icon={<Droplets className="h-4 w-4" />} subtitle={`Goal ${d.water.goalMl} ml`} />
          <div className="flex items-center gap-4">
            <ProgressRing value={pct} size={96} color="var(--c1)">
              <span className="stat text-lg font-bold">{d.water.totalMl}</span>
              <span className="-mt-4 block text-[10px] text-muted">ml</span>
            </ProgressRing>
            <div className="flex flex-1 flex-col gap-2">
              {[100, 250, 500].map((ml) => (
                <Button key={ml} size="sm" variant="soft" onClick={() => run(() => api.post('/health/water', { amountMl: ml }), `+${ml} ml 💧`, ['water'])}>
                  + {ml} ml
                </Button>
              ))}
            </div>
          </div>
        </Card>
      );
    }
    case 'sleep':
      return (
        <Card className="h-full">
          <CardHeader title="Sleep" icon={<Moon className="h-4 w-4" />} action={<Link to="/health" className="text-xs font-semibold text-primary">Log</Link>} />
          {d.sleep ? (
            <>
              <p className="stat text-3xl font-bold">{fmtDuration(d.sleep.durationMinutes)}</p>
              <p className="text-xs text-muted">
                {fmtTime(d.sleep.bedtime, tz)} → {fmtTime(d.sleep.wakeTime, tz)} {d.sleep.quality ? `· ${'★'.repeat(d.sleep.quality)}` : ''}
              </p>
              <ProgressBar className="mt-3" value={d.sleep.durationMinutes / (me.data?.preferences.sleepGoalMinutes ?? 480)} color="var(--c3)" />
              <p className="mt-2 text-xs text-muted">7-day average: {fmtDuration(d.sleepAvg7)}</p>
            </>
          ) : (
            <EmptyState icon={<Moon className="h-6 w-6" />} title="No sleep logged" text="Try: “I slept at 11 PM and woke up at 7 AM”." />
          )}
        </Card>
      );
    case 'medicines':
      return (
        <Card className="h-full">
          <CardHeader title="Medicines" icon={<Pill className="h-4 w-4" />} action={<Link to="/health" className="text-xs font-semibold text-primary">Manage</Link>} />
          {d.medicines.length === 0 ? (
            <EmptyState icon={<Pill className="h-6 w-6" />} title="No doses today" />
          ) : (
            <ul className="space-y-2">
              {d.medicines.map((m) => (
                <li key={m.medicineId + m.scheduledFor} className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2">
                  <span className="stat w-14 text-xs text-muted">{fmtTime(m.scheduledFor, tz)}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{m.name}</span>
                  {m.status === 'taken' || m.status === 'skipped' ? (
                    <Badge tone={m.status === 'taken' ? 'success' : 'warning'}>{m.status}</Badge>
                  ) : (
                    <>
                      <Button size="sm" variant="soft" onClick={() => run(() => api.post(`/medicines/${m.medicineId}/logs`, { status: 'taken', scheduledFor: m.scheduledFor }), 'Dose logged 💊', ['medicines'])}>
                        Take
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => run(() => api.post(`/medicines/${m.medicineId}/logs`, { status: 'skipped', scheduledFor: m.scheduledFor }), 'Marked skipped', ['medicines'])}>
                        Skip
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      );
    case 'habits':
      return (
        <Card className="h-full">
          <CardHeader title="Habits" icon={<Repeat className="h-4 w-4" />} action={<Link to="/habits" className="text-xs font-semibold text-primary">All habits</Link>} />
          {d.habits.length === 0 ? (
            <EmptyState icon={<Repeat className="h-6 w-6" />} title="Build a habit" text="Start small — drink water, stretch, read 10 pages." />
          ) : (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {d.habits.map((h) => (
                <li key={h.id}>
                  <button
                    disabled={!h.scheduledToday && !h.doneToday}
                    onClick={() => run(() => api.post(`/habits/${h.id}/logs`, { date: d.date, done: !h.doneToday }), h.doneToday ? 'Unchecked' : 'Habit done! 🔥', ['habits'])}
                    className={cn('flex w-full cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-semibold transition disabled:opacity-40', h.doneToday ? 'border-transparent bg-success/15 text-success' : 'border-border bg-surface-2 hover:border-primary')}
                  >
                    <span className="h-3 w-3 rounded-full" style={{ background: h.color ?? 'var(--c2)' }} />
                    <span className="min-w-0 flex-1 truncate">{h.name}</span>
                    {h.streak > 0 && <span className="stat text-xs">🔥{h.streak}</span>}
                    {h.doneToday && <Check className="h-4 w-4" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      );
    case 'memories':
      return (
        <Card>
          <CardHeader title="Pinned memories" icon={<Images className="h-4 w-4" />} action={<Link to="/memories" className="text-xs font-semibold text-primary">Gallery</Link>} />
          {d.pinnedPhotos.length === 0 ? (
            <EmptyState icon={<Images className="h-6 w-6" />} title="Pin your favourite photos" text="They'll appear here to brighten your day." action={<Button size="sm" onClick={() => navigate('/memories?upload=1')}>Upload a photo</Button>} />
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {d.pinnedPhotos.map((p) => (
                <Link key={p.id} to={`/memories?photo=${p.id}`} className="group relative aspect-square overflow-hidden rounded-xl">
                  <img src={p.thumbUrl} alt={p.caption ?? 'Memory'} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
                </Link>
              ))}
            </div>
          )}
        </Card>
      );
    case 'diary':
      return (
        <Card className="h-full">
          <CardHeader title="Recent diary" icon={<BookHeart className="h-4 w-4" />} action={<Link to="/diary" className="text-xs font-semibold text-primary">Open diary</Link>} />
          {d.recentDiary.length === 0 ? (
            <EmptyState icon={<BookHeart className="h-6 w-6" />} title="Your story starts here" text="Write a line about today — or just live it, and your diary fills itself." />
          ) : (
            <ul className="space-y-3">
              {d.recentDiary.map((e) => (
                <li key={e.id}>
                  <Link to={`/diary?date=${e.entryDate}`} className="block rounded-xl bg-surface-2 px-3 py-2 hover:brightness-95">
                    <p className="text-[11px] font-semibold text-muted">{fmtDate(e.entryDate, { day: 'numeric', month: 'short' })} · {e.kind}</p>
                    <p className="line-clamp-2 text-sm">{e.content}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      );
    case 'quickActions':
      return (
        <Card className="h-full">
          <CardHeader title="Quick actions" icon={<Zap className="h-4 w-4" />} />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="gradient" onClick={() => setAssistantOpen(true)}><Sparkles className="h-4 w-4" /> Ask</Button>
            <Button variant="soft" onClick={() => navigate(`/my-day?date=${d.date}&plan=1`)}><Sun className="h-4 w-4" /> Plan my day</Button>
            <Button variant="outline" onClick={() => navigate('/tasks?new=1')}>New task</Button>
            <Button variant="outline" onClick={() => navigate('/calendar?new=1')}>New event</Button>
            <Button variant="outline" onClick={() => navigate('/diary?new=1')}>Write diary</Button>
            <Button variant="outline" onClick={() => navigate('/memories?upload=1')}>Add photo</Button>
          </div>
        </Card>
      );
  }
}

export default function DashboardPage() {
  const today = useToday();
  const me = useMe();
  const update = useUpdatePreferences();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DashboardLayout>([]);
  const dash = useQuery({ queryKey: qk.dashboard(today), queryFn: () => api.get<DashboardData>(`/dashboard${qs({ date: today })}`), enabled: Boolean(me.data) });
  const layout = me.data?.preferences.dashboardLayout ?? [];

  const startEdit = () => {
    setDraft(layout);
    setEditing(true);
  };
  const save = () => {
    update.mutate({ dashboardLayout: draft }, { onSuccess: () => toast.success('Dashboard saved') });
    setEditing(false);
  };

  if (dash.isLoading || !me.data)
    return (
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Skeleton className="h-44 md:col-span-2 xl:col-span-3" />
        {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-52" />)}
      </div>
    );
  if (dash.error) return <EmptyState icon={<Sun className="h-6 w-6" />} title="Couldn't load your day" text={(dash.error as Error).message} action={<Button onClick={() => dash.refetch()}>Try again</Button>} />;

  return (
    <div>
      <div className="mb-4 flex justify-end gap-2">
        {editing ? (
          <>
            <Button variant="outline" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
            <Button size="sm" onClick={save}>Save layout</Button>
          </>
        ) : (
          <Button variant="outline" size="sm" onClick={startEdit}><LayoutGrid className="h-4 w-4" /> Customize</Button>
        )}
      </div>

      {editing ? (
        <Card>
          <p className="mb-3 text-sm text-muted">Drag to reorder, tap the eye to show or hide a widget.</p>
          <Reorder.Group axis="y" values={draft} onReorder={setDraft} className="space-y-2">
            {draft.map((w) => (
              <Reorder.Item key={w.id} value={w} className="flex cursor-grab items-center gap-3 rounded-xl border border-border bg-surface-2 px-3 py-2.5 active:cursor-grabbing">
                <GripVertical className="h-4 w-4 text-muted" />
                <span className={cn('flex-1 text-sm font-semibold', !w.visible && 'text-muted line-through')}>{LABELS[w.id]}</span>
                <Button variant="ghost" size="iconSm" aria-label={w.visible ? `Hide ${LABELS[w.id]}` : `Show ${LABELS[w.id]}`} onClick={() => setDraft((xs) => xs.map((x) => (x.id === w.id ? { ...x, visible: !x.visible } : x)))}>
                  {w.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </Button>
              </Reorder.Item>
            ))}
          </Reorder.Group>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {layout.filter((w) => w.visible).map((w, i) => (
            <motion.div key={w.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className={cn(WIDE.includes(w.id) && 'md:col-span-2 xl:col-span-3')}>
              <Widget id={w.id} d={dash.data!} />
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
