import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { ArrowLeft, Cake, ChevronLeft, ChevronRight, Flag, Heart, Images, Printer, Quote, Repeat, Sparkles, Trophy } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDate, fmtDuration, useTimeZone, useToday } from '@/lib/dates';
import { localDate } from '@lp/shared';
import { qk } from '@/hooks/useMe';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorNote, ProgressBar, Skeleton } from '@/components/ui';
import { Lightbox } from '@/features/memories/Lightbox';
import { entryKindMeta, type YearReview } from './diaryMeta';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function Stat({ label, value, delay }: { label: string; value: string; delay: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay }} className="rounded-2xl bg-white/15 px-4 py-3 backdrop-blur-sm">
      <p className="stat text-3xl font-bold leading-none sm:text-4xl">{value}</p>
      <p className="mt-1 text-xs font-semibold uppercase tracking-wide opacity-90">{label}</p>
    </motion.div>
  );
}

export default function YearReviewPage() {
  const params = useParams();
  const navigate = useNavigate();
  const today = useToday();
  const tz = useTimeZone();
  const currentYear = Number(today.slice(0, 4));
  const parsed = Number(params.year);
  const year = Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100 ? parsed : currentYear;
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);

  const q = useQuery({ queryKey: qk.year(year), queryFn: () => api.get<YearReview>(`/diary/year/${year}`) });
  const d = q.data;

  const hasAnything =
    d && (d.photos.length || d.goals.length || d.milestones.length || d.memorable.length || d.occasions.length || d.totals.tasksCompleted || d.totals.habitCheckins || d.totals.diaryEntries || d.totals.events);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link to={`/diary?tab=year&date=${year}-01-01`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-text">
          <ArrowLeft className="h-4 w-4" /> Back to diary
        </Link>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => navigate(`/year/${year - 1}`)} aria-label="Previous year">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="stat w-14 text-center text-lg font-bold">{year}</span>
          <Button variant="outline" size="icon" onClick={() => navigate(`/year/${year + 1}`)} disabled={year >= currentYear} aria-label="Next year">
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="gradient" onClick={() => window.print()} disabled={!d}>
            <Printer className="h-4 w-4" /> Export PDF
          </Button>
        </div>
      </div>

      {q.isLoading ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-64" />
          <Skeleton className="h-48" />
        </div>
      ) : q.error || !d ? (
        <ErrorNote error={q.error ?? new Error('Could not load your year')} />
      ) : (
        <div className="flex flex-col gap-6">
          {/* Hero */}
          <section className="hero-gradient relative overflow-hidden rounded-[var(--radius)] p-6 text-white shadow-xl sm:p-8" style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>
            <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-52 w-52 rounded-full bg-white/15 blur-2xl" />
            <p className="text-sm font-semibold uppercase tracking-[0.2em] opacity-90">My Life</p>
            <h1 className="font-display text-4xl font-extrabold [text-shadow:0_2px_6px_rgba(0,0,0,.2)] sm:text-5xl">{year} in Review</h1>
            <p className="mt-1 max-w-xl text-sm opacity-95">Every number here comes from what you recorded — your year, in your own data.</p>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Tasks completed" value={String(d.totals.tasksCompleted)} delay={0.05} />
              <Stat label="Litres of water" value={(d.totals.waterMl / 1000).toFixed(d.totals.waterMl >= 100_000 ? 0 : 1)} delay={0.1} />
              <Stat label="Avg sleep" value={d.totals.avgSleepMinutes ? fmtDuration(d.totals.avgSleepMinutes) : '—'} delay={0.15} />
              <Stat label="Habit check-ins" value={String(d.totals.habitCheckins)} delay={0.2} />
              <Stat label="Diary entries" value={String(d.totals.diaryEntries)} delay={0.25} />
              <Stat label="Photos" value={String(d.totals.photos)} delay={0.3} />
              <Stat label="Events" value={String(d.totals.events)} delay={0.35} />
              <Stat label="Goals achieved" value={String(d.goals.length)} delay={0.4} />
            </div>
          </section>

          {!hasAnything && (
            <Card>
              <EmptyState icon={<Sparkles className="h-6 w-6" />} title={`Nothing recorded in ${year} yet`} text="As you log days, photos, habits and goals, your year in review fills itself in." />
            </Card>
          )}

          {/* Photos */}
          {d.photos.length > 0 && (
            <Card>
              <CardHeader title="Favourite photos" icon={<Images className="h-5 w-5" />} subtitle="Pinned memories first" />
              <div className="grid auto-rows-[110px] grid-cols-3 gap-2 sm:auto-rows-[140px] sm:grid-cols-4">
                {d.photos.slice(0, 12).map((p, i) => (
                  <button
                    key={p.id}
                    onClick={() => setPhotoIndex(i)}
                    className={`relative cursor-pointer overflow-hidden rounded-2xl border border-border ${i === 0 ? 'col-span-2 row-span-2' : ''}`}
                    aria-label={`Open photo${p.caption ? `: ${p.caption}` : ''}`}
                  >
                    <img src={i === 0 ? p.url : p.thumbUrl} alt={p.caption ?? ''} loading="lazy" className="h-full w-full object-cover" />
                    {p.caption && i === 0 && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 p-3 text-left text-sm font-semibold text-white">{p.caption}</span>}
                  </button>
                ))}
              </div>
            </Card>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            {d.goals.length > 0 && (
              <Card>
                <CardHeader title="Goals achieved" icon={<Trophy className="h-5 w-5" />} />
                <ul className="flex flex-col gap-2.5">
                  {d.goals.map((g) => (
                    <li key={g.id} className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
                      <span className="text-2xl" aria-hidden>
                        🏆
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold">{g.title}</p>
                        {g.achievedAt && <p className="text-xs text-muted">Achieved {fmtDate(localDate(new Date(g.achievedAt), tz), { day: 'numeric', month: 'long' })}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {d.milestones.length > 0 && (
              <Card>
                <CardHeader title="Milestones" icon={<Flag className="h-5 w-5" />} />
                <ol className="relative flex flex-col gap-3 border-l-2 border-border pl-5">
                  {d.milestones.map((m, i) => (
                    <li key={i} className="relative">
                      <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full bg-primary ring-4 ring-bg" aria-hidden />
                      <p className="font-semibold">{m.title}</p>
                      <p className="text-xs text-muted">
                        {m.goalTitle} · {fmtDate(localDate(new Date(m.doneAt), tz), { day: 'numeric', month: 'short' })}
                      </p>
                    </li>
                  ))}
                </ol>
              </Card>
            )}

            {d.habits.length > 0 && (
              <Card>
                <CardHeader title="Habit progress" icon={<Repeat className="h-5 w-5" />} />
                <ul className="flex flex-col gap-3.5">
                  {(() => {
                    const max = Math.max(1, ...d.habits.map((h) => h.daysDone));
                    return d.habits.map((h) => (
                      <li key={h.name}>
                        <div className="mb-1 flex items-center justify-between text-sm">
                          <span className="font-semibold">{h.name}</span>
                          <span className="stat text-muted">
                            {h.daysDone} check-ins · best {h.bestStreak} {h.unit}
                          </span>
                        </div>
                        <ProgressBar value={h.daysDone / max} color={h.color ?? 'var(--primary)'} />
                      </li>
                    ));
                  })()}
                </ul>
              </Card>
            )}

            {d.occasions.length > 0 && (
              <Card>
                <CardHeader title="Birthdays & special occasions" icon={<Cake className="h-5 w-5" />} />
                <ul className="grid gap-2 sm:grid-cols-2">
                  {d.occasions.map((o, i) => (
                    <li key={i} className="flex items-center gap-2.5 rounded-2xl bg-surface-2 p-2.5">
                      <span className="text-xl" aria-hidden>
                        {o.kind === 'birthday' ? '🎂' : '💝'}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{o.title}</p>
                        <p className="text-xs text-muted">{fmtDate(o.date, { day: 'numeric', month: 'long' })}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>

          {d.memorable.length > 0 && (
            <Card>
              <CardHeader title="Memorable diary entries" icon={<Quote className="h-5 w-5" />} />
              <div className="grid gap-3 sm:grid-cols-2">
                {d.memorable.map((e) => (
                  <figure key={e.id} className="rounded-2xl border border-border bg-surface-2 p-4">
                    <blockquote className="line-clamp-6 font-display text-[15px] italic leading-relaxed">“{e.content}”</blockquote>
                    <figcaption className="mt-2 flex items-center gap-2 text-xs text-muted">
                      <Badge>
                        {entryKindMeta(e.kind).emoji} {entryKindMeta(e.kind).label}
                      </Badge>
                      {fmtDate(e.entryDate, { day: 'numeric', month: 'long' })}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </Card>
          )}

          {hasAnything ? (
            <Card>
              <CardHeader title="Monthly highlights" icon={<Heart className="h-5 w-5" />} />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {d.monthly.map((m, i) => {
                  const quiet = !m.tasks && !m.photos && !m.entries && !m.habits;
                  return (
                    <motion.div
                      key={m.month}
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: i * 0.03 }}
                      className="rounded-2xl border border-border bg-surface-2 p-3"
                      style={{ borderTop: `4px solid var(--c${(i % 6) + 1})` }}
                    >
                      <p className="font-display font-bold">{MONTHS[m.month - 1]}</p>
                      {quiet ? (
                        <p className="mt-1 text-xs text-muted">A quiet month</p>
                      ) : (
                        <ul className="mt-1 space-y-0.5 text-xs text-muted">
                          {m.tasks > 0 && <li>✅ {m.tasks} tasks</li>}
                          {m.habits > 0 && <li>🔁 {m.habits} habit check-ins</li>}
                          {m.entries > 0 && <li>📝 {m.entries} entries</li>}
                          {m.photos > 0 && <li>📷 {m.photos} photos</li>}
                        </ul>
                      )}
                      {m.highlight && <p className="mt-2 line-clamp-2 text-xs font-semibold text-primary">🚩 {m.highlight}</p>}
                    </motion.div>
                  );
                })}
              </div>
            </Card>
          ) : null}
        </div>
      )}
      {d && <Lightbox photos={d.photos} index={photoIndex} onIndex={setPhotoIndex} onClose={() => setPhotoIndex(null)} />}
    </div>
  );
}
