import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { BookOpen, Droplets, Images, ListChecks, Moon, PartyPopper, Repeat, Sparkles } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { addDays, fmtDate, fmtDuration, monthMatrix } from '@/lib/dates';
import { qk } from '@/hooks/useMe';
import { Badge, Card, CardHeader, EmptyState, ErrorNote, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { Lightbox } from '@/features/memories/Lightbox';
import { MOOD_EMOJI, activityScore, entryKindMeta, type PeriodData, type PeriodDay } from './diaryMeta';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function heatStyle(score: number, max: number): React.CSSProperties {
  if (score <= 0) return {};
  const pct = Math.round(20 + (Math.min(score, max) / Math.max(max, 1)) * 70);
  return { background: `color-mix(in srgb, var(--primary) ${pct}%, transparent)` };
}

function DayMini({ d, onOpen, today }: { d: PeriodDay; onOpen: () => void; today: string }) {
  return (
    <button
      onClick={onOpen}
      className={cn('card flex cursor-pointer flex-col gap-2 p-3 text-left transition hover:-translate-y-0.5 hover:border-primary', d.date === today && 'ring-2 ring-primary')}
      aria-label={`Open ${fmtDate(d.date)}`}
    >
      <div className="flex items-center justify-between">
        <span className="font-display text-sm font-bold">{fmtDate(d.date, { weekday: 'short', day: 'numeric' })}</span>
        {d.mood && <span aria-label={`Mood ${d.mood} of 5`}>{MOOD_EMOJI[d.mood]}</span>}
      </div>
      <ul className="flex flex-col gap-1 text-xs text-muted">
        <li className="flex items-center gap-1.5">
          <Droplets className="h-3.5 w-3.5 text-c4" /> {d.waterMl ? `${(d.waterMl / 1000).toFixed(1)} L` : '—'}
        </li>
        <li className="flex items-center gap-1.5">
          <Moon className="h-3.5 w-3.5 text-c5" /> {d.sleepMinutes ? fmtDuration(d.sleepMinutes) : '—'}
        </li>
        <li className="flex items-center gap-1.5">
          <ListChecks className="h-3.5 w-3.5 text-success" /> {d.tasksCompleted} tasks
        </li>
        <li className="flex items-center gap-1.5">
          <Repeat className="h-3.5 w-3.5 text-accent" /> {d.habitsDone} habits
        </li>
        <li className="flex items-center gap-1.5">
          <BookOpen className="h-3.5 w-3.5 text-primary" /> {d.entries} entries · {d.photos} 📷
        </li>
      </ul>
    </button>
  );
}

function MonthGrid({ data, onOpen, today }: { data: PeriodData; onOpen: (d: string) => void; today: string }) {
  const [y, m] = data.from.split('-').map(Number);
  const cells = monthMatrix(y!, m!);
  const byDate = new Map(data.days.map((d) => [d.date, d]));
  const max = Math.max(1, ...data.days.map(activityScore));
  return (
    <div>
      <div className="mb-1 grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-muted">
        {DOW.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((date) => {
          const d = byDate.get(date);
          const inMonth = date >= data.from && date <= data.to;
          return (
            <button
              key={date}
              disabled={!inMonth}
              onClick={() => onOpen(date)}
              className={cn(
                'relative flex aspect-square cursor-pointer flex-col items-start justify-between rounded-xl border border-border p-1.5 text-left transition hover:border-primary disabled:cursor-default disabled:opacity-30',
                date === today && 'ring-2 ring-primary',
              )}
              style={d ? heatStyle(activityScore(d), max) : undefined}
              aria-label={inMonth ? `${fmtDate(date)}${d ? `: ${d.entries} entries, ${d.photos} photos, ${d.tasksCompleted} tasks` : ''}` : undefined}
            >
              <span className="stat text-xs font-bold">{Number(date.slice(8))}</span>
              {d && (
                <span className="flex flex-wrap gap-0.5">
                  {d.entries > 0 && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
                  {d.photos > 0 && <span className="h-1.5 w-1.5 rounded-full bg-c3" />}
                  {d.tasksCompleted > 0 && <span className="h-1.5 w-1.5 rounded-full bg-success" />}
                  {d.mood && <span className="text-[10px] leading-none">{MOOD_EMOJI[d.mood]}</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function YearHeatmap({ data, onOpen, today }: { data: PeriodData; onOpen: (d: string) => void; today: string }) {
  const byDate = new Map(data.days.map((d) => [d.date, d]));
  const max = Math.max(1, ...data.days.map(activityScore));
  const firstDow = (new Date(`${data.from}T00:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(data.from, -firstDow);
  const weeks: string[][] = [];
  for (let w = start; w <= data.to; w = addDays(w, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(w, i)));
  return (
    <div className="scroll-thin overflow-x-auto pb-2">
      <div className="flex gap-[3px]" role="grid" aria-label="Year activity heat map">
        {weeks.map((week) => (
          <div key={week[0]} className="flex flex-col gap-[3px]" role="row">
            {week.map((date) => {
              const d = byDate.get(date);
              const inYear = date >= data.from && date <= data.to;
              return (
                <button
                  key={date}
                  role="gridcell"
                  disabled={!inYear}
                  onClick={() => onOpen(date)}
                  title={inYear ? `${fmtDate(date, { day: 'numeric', month: 'short' })}${d ? ` · ${d.entries} entries · ${d.photos} photos · ${d.tasksCompleted} tasks` : ''}` : undefined}
                  aria-label={inYear ? fmtDate(date) : undefined}
                  className={cn('h-3.5 w-3.5 cursor-pointer rounded-[4px] bg-surface-2 disabled:invisible', date === today && 'ring-2 ring-primary')}
                  style={d ? heatStyle(activityScore(d), max) : undefined}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-1.5 text-[11px] text-muted">
        Less
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <span key={f} className="h-3 w-3 rounded-[3px] bg-surface-2" style={f ? heatStyle(f * max, max) : undefined} />
        ))}
        More
      </div>
    </div>
  );
}

export function PeriodView({ period, date, today, onOpenDay }: { period: 'week' | 'month' | 'year'; date: string; today: string; onOpenDay: (d: string) => void }) {
  const q = useQuery({ queryKey: qk.diaryPeriod(period, date), queryFn: () => api.get<PeriodData>(`/diary/period${qs({ period, date })}`) });
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);

  if (q.isLoading) return <Skeleton className="h-96" />;
  if (q.error || !q.data) return <ErrorNote error={q.error ?? new Error('Could not load')} />;
  const data = q.data;
  const recorded = data.days.filter((d) => activityScore(d) > 0);
  const sleepDays = data.days.filter((d) => d.sleepMinutes);
  const waterDays = data.days.filter((d) => d.waterMl > 0);
  const totals = {
    tasks: data.days.reduce((s, d) => s + d.tasksCompleted, 0),
    habits: data.days.reduce((s, d) => s + d.habitsDone, 0),
    entries: data.days.reduce((s, d) => s + d.entries, 0),
    photos: data.days.reduce((s, d) => s + d.photos, 0),
    avgSleep: sleepDays.length ? sleepDays.reduce((s, d) => s + d.sleepMinutes!, 0) / sleepDays.length : null,
    avgWater: waterDays.length ? waterDays.reduce((s, d) => s + d.waterMl, 0) / waterDays.length : null,
  };
  const title = period === 'week' ? `Week of ${fmtDate(data.from, { day: 'numeric', month: 'long' })}` : period === 'month' ? fmtDate(data.from, { month: 'long', year: 'numeric' }) : data.from.slice(0, 4);

  return (
    <div className="flex flex-col gap-5">
      {period === 'year' && (
        <Link to={`/year/${data.from.slice(0, 4)}`} className="hero-gradient flex items-center justify-between gap-4 rounded-[var(--radius)] p-5 text-white shadow-lg transition hover:brightness-110">
          <div>
            <p className="font-display text-xl font-extrabold [text-shadow:0_1px_2px_rgba(0,0,0,.25)]">My Life – {data.from.slice(0, 4)} in Review</p>
            <p className="text-sm opacity-95">Photos, milestones, habits and highlights — ready to save as PDF.</p>
          </div>
          <PartyPopper className="h-10 w-10 shrink-0" />
        </Link>
      )}

      <Card>
        <CardHeader title={title} subtitle={`${recorded.length} day${recorded.length === 1 ? '' : 's'} with records`} icon={<Sparkles className="h-5 w-5" />} />
        <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ['Tasks done', String(totals.tasks)],
            ['Habit check-ins', String(totals.habits)],
            ['Diary entries', String(totals.entries)],
            ['Photos', String(totals.photos)],
            ['Avg sleep', totals.avgSleep ? fmtDuration(totals.avgSleep) : '—'],
            ['Avg water', totals.avgWater ? `${(totals.avgWater / 1000).toFixed(1)} L` : '—'],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-surface-2 px-3 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
              <p className="stat text-xl font-bold">{value}</p>
            </div>
          ))}
        </div>
        {period === 'week' ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            {data.days.map((d, i) => (
              <motion.div key={d.date} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                <DayMini d={d} today={today} onOpen={() => onOpenDay(d.date)} />
              </motion.div>
            ))}
          </div>
        ) : period === 'month' ? (
          <MonthGrid data={data} onOpen={onOpenDay} today={today} />
        ) : (
          <YearHeatmap data={data} onOpen={onOpenDay} today={today} />
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Journal entries" icon={<BookOpen className="h-5 w-5" />} subtitle={data.entries.length ? `${data.entries.length} entr${data.entries.length === 1 ? 'y' : 'ies'}` : undefined} />
          {data.entries.length === 0 ? (
            <EmptyState icon={<BookOpen className="h-6 w-6" />} title="No journal entries" text="Entries you write will collect here." />
          ) : (
            <ul className="scroll-thin flex max-h-[28rem] flex-col gap-2.5 overflow-y-auto pr-1">
              {data.entries.map((e) => (
                <li key={e.id}>
                  <button onClick={() => onOpenDay(e.entryDate)} className="w-full cursor-pointer rounded-2xl border border-border bg-surface-2 p-3 text-left transition hover:border-primary">
                    <div className="mb-1 flex items-center gap-2 text-xs text-muted">
                      <span className="font-semibold text-text">{fmtDate(e.entryDate, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                      <Badge>
                        {entryKindMeta(e.kind).emoji} {entryKindMeta(e.kind).label}
                      </Badge>
                    </div>
                    <p className="line-clamp-3 text-sm">{e.content}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title="Photos" icon={<Images className="h-5 w-5" />} />
            {data.photos.length === 0 ? (
              <p className="text-sm text-muted">No photos in this period.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {data.photos.map((p, i) => (
                  <button key={p.id} onClick={() => setPhotoIndex(i)} className="aspect-square cursor-pointer overflow-hidden rounded-xl border border-border" aria-label={`Open photo from ${fmtDate(p.takenOn)}`}>
                    <img src={p.thumbUrl} alt={p.caption ?? ''} loading="lazy" className="h-full w-full object-cover transition hover:scale-105" />
                  </button>
                ))}
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Summaries" icon={<Sparkles className="h-5 w-5" />} />
            {data.summaries.length === 0 ? (
              <p className="text-sm text-muted">No summaries yet — generate one from any day.</p>
            ) : (
              <ul className="scroll-thin flex max-h-80 flex-col gap-2.5 overflow-y-auto pr-1">
                {data.summaries.map((s) => (
                  <li key={s.id}>
                    <button onClick={() => onOpenDay(s.periodStart)} className="w-full cursor-pointer rounded-2xl bg-surface-2 p-3 text-left transition hover:bg-primary-soft">
                      <p className="mb-1 text-xs font-semibold text-muted">
                        {fmtDate(s.periodStart, { weekday: 'short', day: 'numeric', month: 'short' })} · {s.generator === 'ai' ? 'AI summary' : 'Auto summary'}
                      </p>
                      <p className="line-clamp-3 text-sm">{s.content}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
      <Lightbox photos={data.photos} index={photoIndex} onIndex={setPhotoIndex} onClose={() => setPhotoIndex(null)} />
    </div>
  );
}
