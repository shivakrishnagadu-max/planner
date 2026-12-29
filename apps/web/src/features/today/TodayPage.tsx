import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence } from 'framer-motion';
import { Bell, Bookmark, CalendarDays, Clock, Cloud, CloudRain, Flower2, HeartPulse, Laugh, Lightbulb, ListChecks, Meh, Pill, Plus, Repeat, SkipForward, Smile, Sparkles, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { dayRangeUtc, formatMoney, toWallClock, type DashboardData, type EventOccurrence, type IdeaSuggestion, type MedicineDose, type Reminder, type SavedItem, type Task, extractUrl } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { qk, useInvalidate, useMe } from '@/hooks/useMe';
import { atLocalTime, fmtDate, fmtTime, greeting, localDate, useTimeZone, useToday } from '@/lib/dates';
import { Button, Card, CardHeader, Input, ProgressBar, Skeleton, SkeletonRows } from '@/components/ui';
import { cn } from '@/lib/cn';
import { TodayCheckins } from '@/features/track';
import { DiyaRow, EveningCard, LiveSky, TrainLine, modeFor, type DayMode } from './TodayVisuals';
import { TaskRow } from '@/features/tasks/TasksPage';
import { FrogHero, FrogHint } from '@/features/tasks/TaskVisuals';
import { IdeaThumb, useAddIdeaToTasks } from '@/features/saved/IdeaParts';
import { TaskDialog } from '@/features/tasks/TaskDialog';
import { PlanDialog } from './PlanDialog';
import { SlowLoadNote } from './SlowLoadNote';

interface ScheduleItem {
  key: string;
  at: Date;
  end?: Date;
  title: string;
  kind: 'event' | 'task' | 'reminder';
}

function TodayTasks({ date }: { date: string }) {
  const tz = useTimeZone();
  const invalidate = useInvalidate();
  const me = useMe();
  const [title, setTitle] = useState('');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Task | null>(null);
  const tasks = useQuery({ queryKey: qk.tasks({ date, status: 'pending', scope: 'today' }), queryFn: () => api.get<Task[]>(`/tasks${qs({ date, status: 'pending' })}`) });
  const must = useQuery({ queryKey: qk.tasks({ status: 'pending', scope: 'must-do' }), queryFn: async () => (await api.get<Task[]>('/tasks?status=pending&pageSize=200')).filter((t) => t.isTopPriority) });

  const rest = (tasks.data ?? []).filter((t) => !t.isTopPriority);
  const [frog, ...moreMust] = must.data ?? [];

  const add = async () => {
    if (!title.trim()) return;
    setAdding(true);
    try {
      // "For today": due at the end of the user's day (or the end of the day if that has passed).
      const end = me.data?.preferences.dayEnd ?? '22:00';
      let due = atLocalTime(date, end, tz);
      if (due.getTime() <= Date.now()) due = atLocalTime(date, '23:59', tz);
      await api.post('/tasks', { title: title.trim(), dueAt: due.toISOString() });
      setTitle('');
      invalidate(['tasks']);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAdding(false);
    }
  };

  return (
    <Card>
      <CardHeader title="To do today" icon={<ListChecks className="h-4 w-4" />} action={<Link to="/plan/tasks" className="text-xs font-semibold text-primary">All tasks</Link>} />
      {tasks.isLoading || must.isLoading ? (
        <SkeletonRows />
      ) : (
        <div className="space-y-4">
          {/* Eat the frog first: the top must-do gets the big card, the other must-dos follow. */}
          {frog ? <FrogHero key={frog.id} task={frog} others={moreMust.length} onOpen={() => setOpen(frog)} /> : <FrogHint />}
          {moreMust.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Then the must-dos</p>
              <ul className="space-y-2">
                <AnimatePresence initial={false}>
                  {moreMust.map((t) => (
                    <TaskRow key={t.id} task={t} onOpen={() => setOpen(t)} compact />
                  ))}
                </AnimatePresence>
              </ul>
            </div>
          )}
          {rest.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Also today</p>
              <ul className="space-y-2">
                <AnimatePresence initial={false}>
                  {rest.map((t) => (
                    <TaskRow key={t.id} task={t} onOpen={() => setOpen(t)} compact />
                  ))}
                </AnimatePresence>
              </ul>
            </div>
          )}
          {!(must.data ?? []).length && !rest.length && <p className="text-sm text-muted">Nothing else due today.</p>}
          <SavedForToday date={date} />
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void add();
            }}
          >
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add something for today…" maxLength={200} aria-label="New task for today" className="h-10" />
            <Button type="submit" size="icon" loading={adding} aria-label="Add task for today" disabled={!title.trim()}>
              <Plus className="h-4 w-4" />
            </Button>
          </form>
        </div>
      )}
      <TaskDialog open={!!open} task={open} onClose={() => setOpen(null)} />
    </Card>
  );
}

/** Things you saved to try today, one tap from being a task. */
function SavedForToday({ date }: { date: string }) {
  const ideas = useQuery({ queryKey: ['saved', 'ideas', date], queryFn: () => api.get<IdeaSuggestion[]>(`/saved/ideas${qs({ date, limit: 5 })}`) });
  const add = useAddIdeaToTasks();
  const mine = (ideas.data ?? []).filter((i) => i.reason === 'for_day');
  if (!mine.length) return null;
  return (
    <div className="rounded-2xl border border-dashed border-primary/40 p-2.5">
      <p className="mb-1.5 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-primary">
        <Lightbulb className="h-3.5 w-3.5" /> Saved to try today
      </p>
      <ul className="space-y-1.5">
        {mine.map((i) => (
          <li key={i.id} className="flex items-center gap-2.5">
            <IdeaThumb item={i} className="h-9 w-9 shrink-0 rounded-lg" />
            <span className="min-w-0 flex-1">
              {i.url ? (
                <a href={i.url} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-semibold hover:underline">
                  {i.title}
                </a>
              ) : (
                <span className="block truncate text-sm font-semibold">{i.title}</span>
              )}
              {i.note && <span className="block truncate text-xs text-muted">{i.note}</span>}
            </span>
            <Button size="sm" variant="soft" className="h-8" loading={add.isPending && add.variables?.id === i.id} onClick={() => add.mutate({ id: i.id, date })}>
              <Plus className="h-3.5 w-3.5" /> Task
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Schedule({ date, onPlan }: { date: string; onPlan: () => void }) {
  const tz = useTimeZone();
  const events = useQuery({ queryKey: qk.events(date, date), queryFn: () => api.get<EventOccurrence[]>(`/calendar/events${qs({ from: date, to: date })}`) });
  const tasks = useQuery({ queryKey: qk.tasks({ date, status: 'pending', scope: 'today' }), queryFn: () => api.get<Task[]>(`/tasks${qs({ date, status: 'pending' })}`) });
  const reminders = useQuery({ queryKey: qk.reminders, queryFn: () => api.get<Reminder[]>('/reminders?status=active') });
  const { start, end } = dayRangeUtc(date, tz);

  const items = useMemo(() => {
    const out: ScheduleItem[] = [];
    for (const e of events.data ?? []) if (!e.allDay) out.push({ key: `e${e.id}${e.occurrenceStart}`, at: new Date(e.occurrenceStart), end: new Date(e.occurrenceEnd), title: e.title, kind: 'event' });
    for (const t of tasks.data ?? []) {
      if (!t.scheduledStart) continue;
      const s = new Date(t.scheduledStart);
      if (s >= start && s < end) out.push({ key: `t${t.id}`, at: s, end: new Date(s.getTime() + (t.estimateMinutes ?? 30) * 60_000), title: t.title, kind: 'task' });
    }
    for (const r of reminders.data ?? []) {
      const at = r.snoozedUntil ?? r.nextFireAt;
      // A task's own reminder is shown with the task; medicine doses are in Check in.
      const x = r as Reminder & { taskId?: string | null; medicineId?: string | null };
      if (at && !x.taskId && !x.medicineId && new Date(at) >= start && new Date(at) < end) out.push({ key: `r${r.id}`, at: new Date(at), title: r.title, kind: 'reminder' });
    }
    return out.sort((a, b) => a.at.getTime() - b.at.getTime());
  }, [events.data, tasks.data, reminders.data, start, end]);
  const allDay = (events.data ?? []).filter((e) => e.allDay);
  const now = Date.now();

  return (
    <Card>
      <CardHeader
        title="Schedule"
        icon={<CalendarDays className="h-4 w-4" />}
        action={
          <Button size="sm" variant="soft" onClick={onPlan}>
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent-warm)]" strokeWidth={1.75} /> Plan my day
          </Button>
        }
      />
      {events.isLoading ? (
        <SkeletonRows rows={2} />
      ) : (
        <>
          {allDay.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {allDay.map((e) => (
                <span key={e.id} className="rounded-full bg-accent/15 px-2.5 py-1 text-xs font-semibold">
                  {e.kind === 'birthday' ? '🎂 ' : e.kind === 'anniversary' ? '💝 ' : ''}
                  {e.title}
                </span>
              ))}
            </div>
          )}
          <TrainLine stops={items.map((i) => ({ key: i.key, at: i.at, end: i.end, title: i.title }))} tz={tz} />
          {items.length ? (
            <ol className="space-y-1.5">
              {items.map((i) => (
                <li key={i.key} className={cn('flex items-center gap-3 rounded-xl px-3 py-2', i.kind === 'task' ? 'bg-primary-soft' : 'bg-surface-2', (i.end ?? i.at).getTime() < now && 'opacity-50')}>
                  <span className="stat w-16 shrink-0 text-xs font-semibold text-muted">{fmtTime(i.at, tz)}</span>
                  {i.kind === 'event' ? <CalendarDays className="h-3.5 w-3.5 shrink-0" /> : i.kind === 'task' ? <Clock className="h-3.5 w-3.5 shrink-0 text-primary" /> : <Bell className="h-3.5 w-3.5 shrink-0" />}
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{i.title}</span>
                  {i.end && <span className="shrink-0 text-[11px] text-muted">until {fmtTime(i.end, tz)}</span>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">{allDay.length ? 'No timed plans.' : 'Nothing scheduled — the day is yours.'}</p>
          )}
        </>
      )}
    </Card>
  );
}

function MoneyToday({ m }: { m: DashboardData['money'] | undefined }) {
  const navigate = useNavigate();
  if (!m)
    return (
      <Card>
        <CardHeader title="Money" icon={<Wallet className="h-4 w-4" />} />
        <Skeleton className="h-4 w-3/5" />
      </Card>
    );
  const fmt = (n: number) => (m.currency ? formatMoney(n, m.currency) : n.toLocaleString(undefined, { maximumFractionDigits: 2 }));
  const pct = m.monthBudget ? m.month / m.monthBudget : null;
  return (
    <Card>
      <CardHeader
        title="Money"
        icon={<Wallet className="h-4 w-4" />}
        action={
          <Button size="sm" variant="soft" onClick={() => navigate('/money?add=1')}>
            <Plus className="h-3.5 w-3.5" /> Expense
          </Button>
        }
      />
      <Link to="/money" className="block">
        <p className="text-sm">
          <span className="tabular font-semibold">{fmt(m.today)}</span> <span className="text-muted">today · </span>
          <span className="tabular font-semibold">{fmt(m.month)}</span> <span className="text-muted">this month</span>
        </p>
        {pct !== null && (
          <>
            <ProgressBar className="mt-2" value={Math.min(1, pct)} color={pct > 1 ? 'var(--danger)' : pct > 0.8 ? 'var(--warning)' : 'var(--success)'} />
            <p className={cn('mt-1 text-xs', pct > 1 ? 'font-semibold text-danger' : 'text-muted')}>
              {pct > 1 ? `${fmt(m.month - m.monthBudget!)} over budget` : `${fmt(m.monthBudget! - m.month)} left this month`}
            </p>
          </>
        )}
      </Link>
    </Card>
  );
}

/** Check in, slimmed by time of day. In the evening it's just "Medicines", and it hides when there are none. */
function CheckInCard({ date, view }: { date: string; view: DayMode }) {
  const trackWater = useMe().data?.preferences.trackWater ?? false;
  const doses = useQuery({ queryKey: qk.doses(date), queryFn: () => api.get<MedicineDose[]>(`/medicines/doses${qs({ date })}`) });
  if (view === 'evening' && !trackWater && (doses.isLoading || !doses.data?.length)) return null;
  const evening = view === 'evening';
  return (
    <Card>
      <CardHeader
        title={evening ? (trackWater ? 'Medicines & water' : 'Medicines') : 'Sleep, medicines & water'}
        icon={evening ? <Pill className="h-4 w-4" /> : <HeartPulse className="h-4 w-4" />}
        action={<Link to="/track" className="text-xs font-semibold text-primary">Track</Link>}
      />
      <TodayCheckins date={date} view={view} hideMood />
    </Card>
  );
}


const MOOD_CHIPS = [
  { value: 1, label: 'Rough', Icon: CloudRain },
  { value: 2, label: 'Low', Icon: Cloud },
  { value: 3, label: 'Okay', Icon: Meh },
  { value: 4, label: 'Good', Icon: Smile },
  { value: 5, label: 'Great', Icon: Laugh },
];

/** Compact single-row mood bar tucked into the greeting banner; same mood state as Track. */
function MoodChipBar({ date }: { date: string }) {
  const invalidate = useInvalidate();
  const mood = useQuery({ queryKey: qk.mood(date, date), queryFn: () => api.get<{ id: string; mood: number }[]>(`/health/mood${qs({ from: date, to: date })}`) });
  const setMood = useMutation({
    mutationFn: (m: number | null) => api.put('/health/mood/day', { date, mood: m }),
    onSuccess: () => invalidate(['mood']),
    onError: (e) => toast.error((e as Error).message),
  });
  const now = mood.data?.length ? mood.data[mood.data.length - 1]!.mood : null;
  return (
    <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5" role="radiogroup" aria-label="How are you feeling?">
      <span className="shrink-0 text-xs font-medium opacity-90">How are you feeling?</span>
      {MOOD_CHIPS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={now === value}
          disabled={setMood.isPending}
          onClick={() => setMood.mutate(now === value ? null : value)}
          className={cn(
            'inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition duration-150 active:scale-[0.98] disabled:opacity-60',
            now === value ? 'bg-white text-[#4C1D95]' : 'bg-black/15 text-white hover:bg-black/25',
          )}
        >
          <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden /> {label}
        </button>
      ))}
    </div>
  );
}

/** One untried saved item at a time: add it to today, or skip to the next. Empty: quick-save input. */
function TrySomethingSaved({ date }: { date: string }) {
  const invalidate = useInvalidate();
  const saved = useQuery({ queryKey: ['saved'], queryFn: () => api.get<SavedItem[]>('/saved') });
  const add = useAddIdeaToTasks();
  const [idx, setIdx] = useState(0);
  const [draft, setDraft] = useState('');
  const save = useMutation({
    mutationFn: (text: string) => {
      const url = extractUrl(text);
      return api.post<SavedItem>('/saved', { url, title: url ? null : text, note: url && text !== url ? text.replace(url, '').trim() || null : null, tags: [], tryOn: null, tryAt: null });
    },
    onSuccess: (item) => {
      invalidate(['saved']);
      setDraft('');
      toast.success(`Saved “${item.title}” to try`);
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const untried = (saved.data ?? []).filter((i) => i.status === 'to_try');
  const item = untried.length ? untried[idx % untried.length] : null;
  return (
    <Card>
      <CardHeader title="Try something saved?" icon={<Bookmark className="h-4 w-4" strokeWidth={1.75} />} action={<Link to="/saved" className="text-xs font-semibold text-primary">Saved to try</Link>} />
      {saved.isLoading ? (
        <SkeletonRows rows={1} />
      ) : item ? (
        <div className="flex items-center gap-3">
          <IdeaThumb item={item} className="h-11 w-11 shrink-0 rounded-xl" />
          <span className="min-w-0 flex-1">
            {item.url ? (
              <a href={item.url} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-semibold hover:underline">{item.title}</a>
            ) : (
              <span className="block truncate text-sm font-semibold">{item.title}</span>
            )}
            {(item.note || item.tags[0]) && <span className="block truncate text-xs text-muted">{item.note ?? `#${item.tags[0]}`}</span>}
          </span>
          <Button size="sm" className="transition duration-150 active:scale-[0.98]" loading={add.isPending} onClick={() => add.mutate({ id: item.id, date })}>
            Add to today
          </Button>
          {untried.length > 1 && (
            <Button size="sm" variant="ghost" className="transition duration-150 active:scale-[0.98]" onClick={() => setIdx((i) => i + 1)}>
              <SkipForward className="h-3.5 w-3.5" strokeWidth={1.75} /> Skip
            </Button>
          )}
        </div>
      ) : (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim()) save.mutate(draft.trim());
          }}
        >
          <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Paste a reel, recipe, or idea to try later…" aria-label="Save something to try later" className="h-10" />
          <Button type="submit" size="sm" loading={save.isPending} disabled={!draft.trim()} className="transition duration-150 active:scale-[0.98]">
            Save
          </Button>
        </form>
      )}
    </Card>
  );
}

/** Slim flower strip: one bloom per task completed today. */
function DoneTodayStrip({ date }: { date: string }) {
  const tz = useTimeZone();
  const tasks = useQuery({
    queryKey: qk.tasks({ status: 'completed', date, scope: 'garden' }),
    queryFn: () => api.get<Task[]>(`/tasks${qs({ status: 'completed', date, pageSize: 200 })}`),
  });
  const done = (tasks.data ?? []).filter((t) => t.completedAt && localDate(new Date(t.completedAt), tz) === date);
  const colours = ['#ff8fab', '#ffb347', '#b39dff', '#6ec6ff', '#ffd166', '#7ee0b5'];
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Done today</h3>
        <span className="tabular text-xs text-muted">{done.length} done</span>
      </div>
      <div className="mt-2 flex min-h-7 flex-wrap items-end gap-1" role="img" aria-label={done.length ? `${done.length} completed today: ${done.map((t) => t.title).join(', ')}` : 'Nothing completed yet today'}>
        {done.length ? (
          done.slice(0, 24).map((t, i) => <Flower2 key={t.id} className="h-6 w-6" strokeWidth={1.75} style={{ color: colours[i % colours.length] }} aria-hidden />)
        ) : (
          <span className="text-xs text-muted">Finish a task and a flower grows here.</span>
        )}
      </div>
      <p className="mt-1.5 text-[11px] text-muted">No streaks to keep.</p>
    </Card>
  );
}

export default function TodayPage() {
  const tz = useTimeZone();
  const today = useToday();
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const [planDate, setPlanDate] = useState<string | null>(null);
  const dash = useQuery({ queryKey: qk.dashboard(today), queryFn: () => api.get<DashboardData>(`/dashboard${qs({ date: today })}`), enabled: Boolean(me.data) });

  // Deep link from the assistant: /?date=YYYY-MM-DD&plan=1 opens Plan My Day for that date.
  useEffect(() => {
    if (params.get('plan') === '1') {
      setPlanDate(params.get('date') ?? today);
      setParams({}, { replace: true });
    }
  }, [params, setParams, today]);

  // Same queries as the "To do today" card (shared cache), so the banner and the list always agree.
  const todays = useQuery({ queryKey: qk.tasks({ date: today, status: 'pending', scope: 'today' }), queryFn: () => api.get<Task[]>(`/tasks${qs({ date: today, status: 'pending' })}`) });
  const must = useQuery({ queryKey: qk.tasks({ status: 'pending', scope: 'must-do' }), queryFn: async () => (await api.get<Task[]>('/tasks?status=pending&pageSize=200')).filter((t) => t.isTopPriority) });
  const hour = toWallClock(new Date(), tz).hour;
  const d = dash.data;
  const loading = me.isLoading || dash.isLoading || todays.isLoading || must.isLoading;
  const firstName = me.data?.profile.displayName?.split(' ')[0];
  const left = todays.data && must.data ? new Set([...todays.data, ...must.data].map((t) => t.id)).size : null;
  const facts =
    d && left !== null
      ? [left ? `${left} thing${left === 1 ? '' : 's'} to do today` : 'Nothing left to do today', d.events.length ? `${d.events.length} event${d.events.length === 1 ? '' : 's'}` : null]
          .filter(Boolean)
          .join(' · ')
      : '';

  // The page reorders through the day: mornings lead with sleep and today's three, evenings with
  // "How was today?". ?mode=morning|day|evening overrides it (handy for a quick look).
  const forced = params.get('mode');
  const mode: DayMode = forced === 'morning' || forced === 'day' || forced === 'evening' ? forced : modeFor(hour);
  const checkIn = <CheckInCard key="checkin" date={today} view={mode} />;
  const habits = (
    <Card key="habits">
      <CardHeader title="Habits" icon={<Repeat className="h-4 w-4" />} action={<Link to="/track" className="text-xs font-semibold text-primary">Manage</Link>} />
      <DiyaRow date={today} mode={mode} />
    </Card>
  );
  const tasksCard = <TodayTasks key="tasks" date={today} />;
  const schedule = <Schedule key="schedule" date={today} onPlan={() => setPlanDate(today)} />;
  const money = <MoneyToday key="money" m={d?.money} />;
  const leftCol = [tasksCard, schedule, <TrySomethingSaved key="try-saved" date={today} />];
  const rightCol = [habits, money, <DoneTodayStrip key="done" date={today} />, checkIn];

  return (
    <div className="space-y-5">
      <LiveSky tz={tz} mode={mode}>
        <p className="text-sm font-semibold opacity-95">{fmtDate(today)}</p>
        <h1 className="mt-0.5 font-display text-3xl font-medium tracking-[-0.02em] sm:text-4xl">
          {greeting(hour)}
          {firstName && `, ${firstName}`}
        </h1>
        {facts && <p className="mt-1 text-sm opacity-95">{facts}</p>}
        {mode !== 'evening' && <MoodChipBar date={today} />}
        <SlowLoadNote loading={loading} />
      </LiveSky>

      {mode === 'evening' && <EveningCard date={today} />}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">{leftCol}</div>
        <div className="min-w-0 space-y-4">{rightCol}</div>
      </div>

      <p className="pt-1 text-center">
        <Link to="/journal" className="font-display text-base italic text-muted transition duration-150 hover:text-primary active:scale-[0.98]">
          Close the day →
        </Link>
      </p>

      <PlanDialog date={planDate ?? today} open={planDate !== null} onClose={() => setPlanDate(null)} />
    </div>
  );
}
