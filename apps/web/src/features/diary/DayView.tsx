import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, Bot, Check, Eye, EyeOff, Images, List, Mic, MicOff, Moon, Pencil, RefreshCw, RotateCcw, Sparkles, Spline, Sun, Trash2, Wand2, X } from 'lucide-react';
import { toast } from 'sonner';
import { formatMoney, localTime, type DailySummary, type DayStats, type DiaryDay, type DiaryEntry, type TimelineItem } from '@lp/shared';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtDuration, fmtTime, useTimeZone, useToday } from '@/lib/dates';
import { useInvalidate, useMe, qk } from '@/hooks/useMe';
import { Badge, Button, Card, CardHeader, ErrorNote, Input, Skeleton, Textarea } from '@/components/ui';
import { cn } from '@/lib/cn';
import { ENTRY_KINDS, MOOD_EMOJI, MOOD_LABEL, SOURCE_META, entryKindMeta, type EntryKind } from './diaryMeta';
import { useSpeech } from './useSpeech';
import { InkWell, PolaroidWall, PromptCard, useInkChars, usePrompt } from './DayVisuals';

// ---------------- One-line summary ----------------
const SLEEP_WORDS = ['', 'slept rough', 'slept okay', 'slept well'];

/** "Spent ₹1,250 · slept well · 2 of 3 habits · feeling good" — each part only when there is data. */
export function daySummaryLine(s: DayStats): string {
  const parts: string[] = [];
  if (s.spent > 0) parts.push(`Spent ${formatMoney(s.spent, s.currency)}`);
  if (s.sleepMinutes) parts.push(`slept ${fmtDuration(s.sleepMinutes)}${s.sleepRating ? ` (${['', 'rough', 'okay', 'well'][s.sleepRating]})` : ''}`);
  else if (s.sleepRating) parts.push(SLEEP_WORDS[s.sleepRating]!);
  if (s.waterMl) parts.push(`${Math.round(s.waterMl / 250)} glass${Math.round(s.waterMl / 250) === 1 ? '' : 'es'} of water`);
  if (s.meditationMinutes) parts.push(`breathed ${s.meditationMinutes} min`);
  if (s.activeMinutes) parts.push(`moved ${s.activeMinutes} min`);
  if (s.habitsScheduled) parts.push(`${s.habitsDone} of ${s.habitsScheduled} habit${s.habitsScheduled === 1 ? '' : 's'}`);
  else if (s.habitsDone) parts.push(`${s.habitsDone} habit${s.habitsDone === 1 ? '' : 's'} done`);
  if (s.tasksCompleted) parts.push(`${s.tasksCompleted} task${s.tasksCompleted === 1 ? '' : 's'} done`);
  if (s.medicinesTaken || s.medicinesSkipped) parts.push(`medicines ${s.medicinesTaken} taken${s.medicinesSkipped ? `, ${s.medicinesSkipped} skipped` : ''}`);
  if (s.mood) parts.push(`feeling ${MOOD_LABEL[s.mood]!.toLowerCase()}`);
  const line = parts.join(' · ');
  return line ? line.charAt(0).toUpperCase() + line.slice(1) : '';
}

function SummaryLine({ day }: { day: DiaryDay }) {
  const line = daySummaryLine(day.stats);
  if (!line) return null;
  return (
    <p className="rounded-2xl border border-border bg-surface px-4 py-3 text-sm font-medium" aria-label="Day at a glance">
      {day.stats.mood ? <span className="mr-1.5" aria-hidden>{MOOD_EMOJI[day.stats.mood]}</span> : null}
      {line}
    </p>
  );
}

// ---------------- Timeline ----------------
function TimelineRow({ item, date, tz, index, compact }: { item: TimelineItem; date: string; tz: string; index: number; compact?: boolean }) {
  const invalidate = useInvalidate();
  const meta = SOURCE_META[item.sourceType] ?? SOURCE_META.diary;
  const Icon = meta.icon;
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(item.label);
  const correct = useMutation({
    mutationFn: (body: { hidden?: boolean; labelOverride?: string | null }) =>
      api.post('/diary/timeline/corrections', { date, sourceType: item.sourceType, sourceId: item.sourceId, ...body }),
    onSuccess: () => {
      invalidate(qk.diary(date));
      setEditing(false);
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const auto = item.origin === 'auto';

  return (
    <motion.li
      layout
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ delay: Math.min(index, 15) * 0.04, type: 'spring', damping: 24, stiffness: 260 }}
      className={cn('group relative flex gap-3 pl-1', compact ? 'pb-1.5' : 'pb-5', item.hidden && 'opacity-50')}
    >
      <div className={cn('flex w-16 shrink-0 flex-col items-end', compact ? 'pt-1.5' : 'pt-2')}>
        <span className="stat text-xs font-bold text-muted">{item.at ? fmtTime(item.at, tz) : 'All day'}</span>
      </div>
      <div className={cn('relative z-10 grid shrink-0 place-items-center text-white shadow-md ring-4 ring-bg', compact ? 'ml-1.5 h-7 w-7 rounded-full' : 'h-10 w-10 rounded-2xl')} style={{ background: meta.color }}>
        <Icon className={compact ? 'h-3.5 w-3.5' : 'h-[18px] w-[18px]'} aria-hidden />
      </div>
      <div className={cn('min-w-0 flex-1 rounded-2xl border border-border bg-surface', compact ? 'px-3 py-1' : 'px-3.5 py-2.5', !auto && 'border-primary/40 bg-primary-soft')}>
        {editing ? (
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (label.trim()) correct.mutate({ labelOverride: label.trim() });
            }}
          >
            <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={300} autoFocus aria-label="Timeline label" />
            <div className="flex gap-1.5">
              <Button type="submit" size="sm" loading={correct.isPending}>
                <Check className="h-4 w-4" /> Save
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className={cn('flex gap-3', compact ? 'min-h-8 items-center' : 'items-start')}>
            <div className="min-w-0 flex-1">
              <p className={cn('leading-snug', compact ? 'truncate text-sm font-medium' : 'font-semibold')}>{item.label}</p>
              {item.detail && !compact && <p className="mt-0.5 text-xs capitalize text-muted">{item.detail}</p>}
              <div className={cn('mt-1.5 flex-wrap items-center gap-1.5', compact ? 'hidden' : 'flex')}>
                {auto ? (
                  <Badge>
                    <Bot className="h-3 w-3" /> Auto-recorded · {meta.label}
                  </Badge>
                ) : (
                  <Badge tone="primary">
                    <Pencil className="h-3 w-3" /> Your entry
                  </Badge>
                )}
                {item.edited && <Badge tone="accent">edited</Badge>}
                {item.hidden && <Badge tone="warning">hidden from diary</Badge>}
              </div>
            </div>
            {item.thumbUrl && <img src={item.thumbUrl} alt="" loading="lazy" className={cn('shrink-0 object-cover', compact ? 'h-7 w-7 rounded-lg' : 'h-14 w-14 rounded-xl')} />}
            {auto && (
              <div className="flex shrink-0 gap-0.5 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                {item.hidden ? (
                  <Button size="iconSm" variant="ghost" onClick={() => correct.mutate({ hidden: false, labelOverride: null })} aria-label="Restore to diary" title="Restore">
                    <RotateCcw className="h-4 w-4" />
                  </Button>
                ) : (
                  <>
                    <Button size="iconSm" variant="ghost" onClick={() => { setLabel(item.label); setEditing(true); }} aria-label="Edit label" title="Edit label">
                      <Pencil className="h-4 w-4" />
                    </Button>
                    {item.edited && (
                      <Button size="iconSm" variant="ghost" onClick={() => correct.mutate({ labelOverride: null })} aria-label="Reset label" title="Reset to original">
                        <RotateCcw className="h-4 w-4" />
                      </Button>
                    )}
                    <Button size="iconSm" variant="ghost" onClick={() => correct.mutate({ hidden: true })} aria-label="Hide from diary" title="Hide from diary">
                      <EyeOff className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </motion.li>
  );
}

// ---------------- Day thread ----------------
/** The thread's gentle wave: y (px) for a position 0..1 along the day. */
const WAVE_H = 132;
const waveY = (f: number) => WAVE_H / 2 + 22 * Math.sin(f * Math.PI * 2.2 + 0.5);
const wavePath = (from: number, to: number) => {
  const pts: string[] = [];
  for (let i = 0; i <= 48; i++) {
    const f = from + ((to - from) * i) / 48;
    pts.push(`${i ? 'L' : 'M'}${(f * 1000).toFixed(1)} ${waveY(f).toFixed(1)}`);
  }
  return pts.join(' ');
};
const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const hourLabel = (m: number) => {
  const h = Math.floor(m / 60) % 24;
  return h === 0 ? '12 AM' : h === 12 ? '12 PM' : h < 12 ? `${h} AM` : `${h - 12} PM`;
};

/**
 * The day as a string of beads from morning to night: one bead per recorded thing, coloured by
 * kind and placed at the time it happened. Tap a bead to see (and correct) it; "List" shows them all.
 */
function DayThread({ day, tz, isToday }: { day: DiaryDay; tz: string; isToday: boolean }) {
  const reduce = useReducedMotion();
  const [showHidden, setShowHidden] = useState(false);
  const [view, setView] = useState<'thread' | 'list'>('thread');
  const [selected, setSelected] = useState<string | null>(null);
  // Bead spacing and hour marks depend on how wide the thread actually is.
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => e && setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);
  const hiddenCount = day.timeline.filter((t) => t.hidden).length;
  const items = day.timeline.filter((t) => showHidden || !t.hidden);
  const timed = items.filter((t) => t.at);
  const allDay = items.filter((t) => !t.at);

  // The thread runs at least 6 AM – 10 PM, stretched to fit anything earlier or later.
  const mins = timed.map((t) => minutesOf(localTime(new Date(t.at!), tz)));
  const nowMin = minutesOf(localTime(new Date(), tz));
  const start = Math.max(0, Math.floor((Math.min(6 * 60, ...mins.map((m) => m - 30)) / 60)) * 60);
  const end = Math.min(24 * 60, Math.ceil((Math.max(22 * 60, ...mins.map((m) => m + 30)) / 60)) * 60);
  const frac = (m: number) => (m - start) / (end - start);
  const nowF = isToday ? Math.max(0, Math.min(1, frac(nowMin))) : 1;

  // Beads that would touch pile up into one neat stack (like coins) with a count; tap it to see
  // them all. A pile sits where its first moment is, so the next pile is always a bead apart.
  const piles: { key: string; f: number; items: TimelineItem[] }[] = [];
  timed
    .map((t, i) => ({ item: t, f: frac(mins[i]!) }))
    .sort((a, b) => a.f - b.f)
    .forEach((b) => {
      const last = piles[piles.length - 1];
      if (last && (b.f - last.f) * width < 46) last.items.push(b.item);
      else piles.push({ key: b.item.key, f: b.f, items: [b.item] });
    });
  const ticks: number[] = [];
  const step = width < 480 ? 360 : 180;
  for (let m = Math.ceil(start / step) * step; m <= end; m += step) ticks.push(m);
  const selPile = piles.find((p) => p.key === selected) ?? null;
  const selItems = selPile ? selPile.items : items.filter((t) => t.key === selected);

  return (
    <Card>
      <CardHeader
        title={<span className="font-display text-2xl font-normal tracking-[-0.02em]">How {isToday ? 'today is going' : `${fmtDate(day.date, { weekday: 'long' })} went`}</span>}
        subtitle="Built only from what you recorded — nothing is invented."
        action={
          <div className="flex items-center gap-1">
            {hiddenCount > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setShowHidden((v) => !v)} aria-pressed={showHidden}>
                {showHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} <span className="hidden sm:inline">{showHidden ? 'Hide hidden' : `Hidden (${hiddenCount})`}</span>
              </Button>
            )}
            {items.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setView((v) => (v === 'thread' ? 'list' : 'thread'))} aria-pressed={view === 'list'}>
                {view === 'thread' ? <List className="h-4 w-4" /> : <Spline className="h-4 w-4" />} {view === 'thread' ? 'List' : 'Thread'}
              </Button>
            )}
          </div>
        }
      />
      <SummaryLine day={day} />

      {view === 'list' ? (
        <ol className="relative mt-4" aria-label="Timeline of the day">
          <span aria-hidden className="absolute bottom-6 left-[calc(6.25rem-1px)] top-3 w-0.5 rounded-full" style={{ background: 'linear-gradient(var(--c1), var(--c3), var(--c5))', opacity: 0.45 }} />
          <AnimatePresence initial>
            {items.map((item, i) => (
              <TimelineRow key={item.key} item={item} index={i} date={day.date} tz={tz} />
            ))}
          </AnimatePresence>
        </ol>
      ) : (
        <>
          {allDay.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-semibold text-muted">All day</span>
              {allDay.map((t) => {
                const meta = SOURCE_META[t.sourceType] ?? SOURCE_META.diary;
                return (
                  <button key={t.key} onClick={() => setSelected(t.key === selected ? null : t.key)} aria-pressed={t.key === selected} className={cn('cursor-pointer rounded-full border px-2.5 py-1 font-semibold', t.key === selected ? 'border-primary' : 'border-border')} style={{ background: `color-mix(in srgb, ${meta.color} 16%, var(--surface))` }}>
                    {t.label}
                  </button>
                );
              })}
            </div>
          )}

          <div ref={box} className="relative mt-2 select-none" style={{ height: WAVE_H + 26 }} role="group" aria-label={`The day as a thread: ${timed.length} timed moment${timed.length === 1 ? '' : 's'}`}>
            <svg viewBox={`0 0 1000 ${WAVE_H}`} preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-[132px] w-full" aria-hidden>
              <motion.path d={wavePath(0, nowF)} fill="none" stroke="var(--text-muted)" strokeOpacity={0.55} strokeWidth={2.5} vectorEffect="non-scaling-stroke" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: 'easeOut' }} />
              {nowF < 1 && <path d={wavePath(nowF, 1)} fill="none" stroke="var(--text-muted)" strokeOpacity={0.35} strokeWidth={2} strokeDasharray="5 6" vectorEffect="non-scaling-stroke" />}
            </svg>
            {/* morning and night ends */}
            <span className="absolute grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full shadow" style={{ left: 0, top: waveY(0), background: '#fcd34d', color: '#78350f' }} aria-hidden>
              <Sun className="h-4 w-4" />
            </span>
            <span className="absolute grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-white shadow" style={{ left: '100%', top: waveY(1), background: '#6366f1' }} aria-hidden>
              <Moon className="h-4 w-4" />
            </span>
            {isToday && nowF > 0 && nowF < 1 && (
              <span className="absolute -translate-x-1/2 text-center" style={{ left: `${nowF * 100}%`, top: waveY(nowF) - 34 }} aria-hidden>
                <span className="block text-[10px] font-bold uppercase tracking-wide text-primary">now</span>
                <motion.span className="mx-auto mt-0.5 block h-2.5 w-2.5 rounded-full bg-primary" animate={reduce ? undefined : { scale: [1, 1.5, 1], opacity: [1, 0.5, 1] }} transition={{ duration: 2, repeat: Infinity }} />
              </span>
            )}
            {piles.map((pile, i) => {
              const n = pile.items.length;
              // The pile's face is its most common kind; the layers underneath show the others.
              const counts = new Map<string, number>();
              pile.items.forEach((t) => counts.set(t.sourceType, (counts.get(t.sourceType) ?? 0) + 1));
              const kinds = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k as TimelineItem['sourceType']);
              const top = pile.items.find((t) => t.sourceType === kinds[0])!;
              const meta = SOURCE_META[top.sourceType] ?? SOURCE_META.diary;
              const Icon = meta.icon;
              const big = n > 1 || ['event', 'photo', 'diary', 'goal'].includes(top.sourceType);
              const on = pile.key === selected;
              const first = fmtTime(pile.items[0]!.at!, tz);
              const last = fmtTime(pile.items[n - 1]!.at!, tz);
              const label = n === 1 ? `${first}: ${top.label}` : `${n} moments, ${first}${last !== first ? ` to ${last}` : ''}`;
              const layers = Math.min(n, 3);
              const size = big ? 40 : 28;
              return (
                <motion.button
                  key={pile.key}
                  initial={reduce ? false : { scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: n === 1 && top.hidden ? 0.45 : 1 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 16, delay: reduce ? 0 : 0.35 + i * 0.05 }}
                  whileHover={reduce ? undefined : { scale: 1.1, y: -2 }}
                  onClick={() => setSelected(on ? null : pile.key)}
                  aria-pressed={on}
                  aria-label={label}
                  title={n === 1 ? `${first} · ${top.label}` : `${label}: ${pile.items.map((t) => t.label).join(', ')}`}
                  className="absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer"
                  style={{ left: `${Math.max(3, Math.min(97, pile.f * 100))}%`, top: waveY(pile.f), width: size, height: size }}
                >
                  {/* the stack: lower layers peek out above, like coins piled up */}
                  {Array.from({ length: layers - 1 }, (_, k) => {
                    const depth = layers - 1 - k; // 2 = furthest back
                    const kind = kinds[depth] ?? kinds[0]!;
                    return (
                      <span
                        key={k}
                        aria-hidden
                        className="absolute inset-0 rounded-full shadow ring-2 ring-surface"
                        style={{ background: (SOURCE_META[kind] ?? meta).color, transform: `translateY(${-depth * 9}px) scale(${1 - depth * 0.05})`, filter: `brightness(${1 - depth * 0.15})` }}
                      />
                    );
                  })}
                  <span className={cn('absolute inset-0 grid place-items-center overflow-hidden rounded-full text-white shadow-md ring-4', on ? 'ring-primary' : 'ring-surface')} style={{ background: meta.color }}>
                    {n === 1 && top.thumbUrl ? <img src={top.thumbUrl} alt="" className="h-full w-full object-cover" /> : <Icon className={big ? 'h-[18px] w-[18px]' : 'h-3.5 w-3.5'} aria-hidden />}
                  </span>
                  {n > 1 && (
                    <span className="absolute -right-2 -top-2 grid h-5 min-w-5 place-items-center rounded-full border border-border px-1 text-[10px] font-bold leading-none text-text shadow-sm" style={{ background: 'linear-gradient(var(--surface), var(--surface)), var(--bg)', transform: `translateY(${-(layers - 1) * 9}px)` }}>
                      {n}
                    </span>
                  )}
                </motion.button>
              );
            })}
            {/* hour marks */}
            {ticks.map((m) => (
              <span key={m} className="absolute bottom-0 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold text-muted" style={{ left: `${Math.max(4, Math.min(96, frac(m) * 100))}%` }}>
                {hourLabel(m)}
              </span>
            ))}
          </div>

          <AnimatePresence mode="wait">
            {selItems.length ? (
              <motion.div key={selected} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4">
                {selItems.length > 1 && (
                  <p className="mb-3 text-sm font-semibold">
                    {selItems.length} moments · {fmtTime(selItems[0]!.at!, tz)}
                    {fmtTime(selItems[selItems.length - 1]!.at!, tz) !== fmtTime(selItems[0]!.at!, tz) && ` – ${fmtTime(selItems[selItems.length - 1]!.at!, tz)}`}
                  </p>
                )}
                <ol className="relative" aria-label={selItems.length > 1 ? 'Moments in this pile' : 'Selected moment'}>
                  {selItems.length > 1 && <span aria-hidden className="absolute bottom-4 left-[calc(6.25rem-1px)] top-3 w-0.5 rounded-full bg-border" />}
                  {selItems.map((t, i) => (
                    <TimelineRow key={t.key} item={t} index={i} date={day.date} tz={tz} compact={selItems.length > 1} />
                  ))}
                </ol>
              </motion.div>
            ) : (
              <motion.p key="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-3 text-center text-xs text-muted">
                {items.length === 0
                  ? 'Nothing recorded yet. Finish a task, log your mood or add a photo, and it appears on the thread.'
                  : `${items.length} moment${items.length === 1 ? '' : 's'} on the thread. Tap a bead${piles.some((p) => p.items.length > 1) ? ' or a pile' : ''} to see it.`}
              </motion.p>
            )}
          </AnimatePresence>

          {/* legend: only the kinds that are on today's thread */}
          {items.length > 0 && (
            <div className="mt-3 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-muted">
              {[...new Set(items.map((t) => SOURCE_META[t.sourceType]?.label ?? 'Journal'))].map((label) => {
                const meta = Object.values(SOURCE_META).find((m) => m.label === label)!;
                return (
                  <span key={label} className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: meta.color }} /> {label}
                  </span>
                );
              })}
            </div>
          )}
        </>
      )}
    </Card>
  );
}

// ---------------- Summary ----------------
function SummaryCard({ day, tz }: { day: DiaryDay; tz: string }) {
  const invalidate = useInvalidate();
  const gen = useMutation({
    mutationFn: () => api.post<DailySummary>(`/diary/day/${day.date}/generate-summary`),
    onSuccess: () => {
      invalidate(qk.diary(day.date));
      toast.success('Your daily summary is ready ✨');
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const s = day.summary;
  const hasRecords = day.timeline.some((t) => !t.hidden) || day.entries.length > 0;
  return (
    <Card className="relative overflow-hidden">
      <CardHeader
        title="Daily summary"
        icon={<Wand2 className="h-5 w-5" />}
        subtitle={s ? `Written ${fmtDateTime(s.generatedAt, tz)}` : 'A short recap of your day'}
      />
      {s?.stale && (
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning" role="status">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Out of date — your records changed since this summary was written.</span>
        </div>
      )}
      {s ? (
        <div className="whitespace-pre-line font-display text-[17px] font-normal leading-relaxed">{s.content}</div>
      ) : (
        <p className="text-sm text-muted">{hasRecords ? 'Generate a summary to see your day told as a story.' : 'Once you record something today, I can write a summary for you.'}</p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant={s?.stale || !s ? 'primary' : 'outline'} onClick={() => gen.mutate()} loading={gen.isPending} disabled={!hasRecords && !s}>
          {s ? <RefreshCw className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />} {s ? 'Regenerate' : 'Generate summary'}
        </Button>
        <p className="text-xs text-muted">Regenerating never changes your journal entries.</p>
      </div>
    </Card>
  );
}

// ---------------- Journal ----------------
export interface JournalHandle {
  focus: () => void;
}

const Composer = forwardRef<JournalHandle, { date: string; entries: DiaryEntry[] }>(function Composer({ date, entries }, ref) {
  const invalidate = useInvalidate();
  const [kind, setKind] = useState<EntryKind>('journal');
  const [content, setContent] = useState('');
  const { prompt, shuffle } = usePrompt(kind, date);
  const ink = useInkChars(entries, content);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => ({
    focus: () => {
      wrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => areaRef.current?.focus(), 250);
    },
  }));
  const speech = useSpeech((text) => setContent((c) => (c ? `${c.trimEnd()} ${text}` : text.charAt(0).toUpperCase() + text.slice(1))));
  const me = useMe();
  const voiceConsent = me.data?.consents?.find((c) => c.purpose === 'voice')?.granted ?? false;

  useEffect(() => {
    if (kind !== 'voice_note' && speech.listening) speech.stop();
  }, [kind, speech]);

  const add = useMutation({
    mutationFn: () => api.post<DiaryEntry>('/diary/entries', { entryDate: date, kind, content: content.trim() }),
    onSuccess: () => {
      setContent('');
      if (speech.listening) speech.stop();
      invalidate(qk.diary(date));
      toast.success('Added to your diary');
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const placeholder =
    kind === 'gratitude' ? 'Today I am grateful for…' : kind === 'note' ? 'A quick note to remember…' : kind === 'voice_note' ? 'Tap the mic and speak — your words appear here.' : 'Write as much or as little as you like…';

  return (
    <div ref={wrapRef} className="rounded-2xl border border-border bg-surface-2 p-3">
      <div role="tablist" aria-label="Entry type" className="mb-3 flex flex-wrap gap-1.5">
        {ENTRY_KINDS.map((k) => (
          <button
            key={k.value}
            role="tab"
            aria-selected={kind === k.value}
            onClick={() => setKind(k.value)}
            className={cn('cursor-pointer rounded-full px-3 py-1.5 text-sm font-semibold transition', kind === k.value ? 'bg-primary text-on-primary shadow-sm' : 'text-muted hover:bg-surface hover:text-text')}
          >
            <span className="inline-flex items-center gap-1.5"><k.icon className="h-4 w-4" strokeWidth={1.75} /> {k.label}</span>
          </button>
        ))}
      </div>
      <PromptCard prompt={prompt} onShuffle={shuffle} />
      <div className="flex items-end gap-3">
      <div className="relative min-w-0 flex-1">
        <Textarea
          ref={areaRef}
          value={content + (speech.interim ? ` ${speech.interim}` : '')}
          onChange={(e) => setContent(e.target.value)}
          placeholder={placeholder}
          maxLength={10000}
          className="min-h-32 bg-surface pr-14 font-display text-[17px] font-normal leading-relaxed"
          aria-label={`Diary entry. ${prompt}`}
        />
        {kind === 'voice_note' && speech.supported && voiceConsent && (
          <button
            type="button"
            onClick={() => (speech.listening ? speech.stop() : speech.start())}
            className={cn('absolute bottom-3 right-3 grid h-11 w-11 cursor-pointer place-items-center rounded-full text-white shadow-lg', speech.listening ? 'bg-danger' : 'bg-primary')}
            aria-label={speech.listening ? 'Stop dictation' : 'Start dictation'}
            aria-pressed={speech.listening}
          >
            {speech.listening && <motion.span className="absolute inset-0 rounded-full bg-danger" animate={{ scale: [1, 1.5], opacity: [0.6, 0] }} transition={{ duration: 1.2, repeat: Infinity }} />}
            {speech.listening ? <MicOff className="relative h-5 w-5" /> : <Mic className="relative h-5 w-5" />}
          </button>
        )}
      </div>
      <InkWell chars={ink} />
      </div>
      {kind === 'voice_note' && (
        <p className={cn('mt-2 text-xs', speech.error ? 'text-danger' : 'text-muted')} role={speech.error ? 'alert' : undefined}>
          {!voiceConsent ? (
            <>Voice consent is off. Turn on Voice dictation in <Link className="font-semibold underline" to="/settings">Settings &gt; Privacy choices</Link> to dictate. Browser speech may send audio to your browser vendor for processing.</>
          ) : !speech.supported
            ? "Voice dictation isn't supported in this browser — you can type your note instead (or use your keyboard's dictation)."
            : speech.error ?? (speech.listening ? '🎙️ Listening… speak naturally, tap the mic to stop.' : 'Tap the mic to dictate. Your audio may be processed by your browser vendor.')}
        </p>
      )}
      <div className="mt-3 flex justify-end">
        <Button onClick={() => add.mutate()} disabled={!content.trim()} loading={add.isPending}>
          <Pencil className="h-4 w-4" /> Save entry
        </Button>
      </div>
    </div>
  );
});

function EntryItem({ entry, tz }: { entry: DiaryEntry; tz: string }) {
  const invalidate = useInvalidate();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(entry.content);
  const [confirm, setConfirm] = useState(false);
  const meta = entryKindMeta(entry.kind);
  const save = useMutation({
    mutationFn: () => api.put<DiaryEntry>(`/diary/entries/${entry.id}`, { content: text.trim() }),
    onSuccess: () => {
      setEditing(false);
      invalidate(qk.diary(entry.entryDate));
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const del = useMutation({
    mutationFn: () => api.del(`/diary/entries/${entry.id}`),
    onSuccess: () => {
      invalidate(qk.diary(entry.entryDate));
      toast.success('Entry deleted');
    },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <motion.li layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl border border-border bg-surface p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge tone={entry.kind === 'gratitude' ? 'accent' : 'primary'}>
            <span className="inline-flex items-center gap-1"><meta.icon className="h-3.5 w-3.5" strokeWidth={1.75} /> {meta.label}</span>
          </Badge>
          <span className="text-xs text-muted">{fmtTime(entry.occurredAt ?? entry.createdAt, tz)}</span>
          {entry.updatedAt !== entry.createdAt && <span className="text-xs text-muted">· edited</span>}
        </div>
        {!editing && (
          <div className="flex gap-0.5">
            <Button size="iconSm" variant="ghost" onClick={() => { setText(entry.content); setEditing(true); }} aria-label="Edit entry">
              <Pencil className="h-4 w-4" />
            </Button>
            {confirm ? (
              <>
                <Button size="sm" variant="danger" onClick={() => del.mutate()} loading={del.isPending}>
                  Delete
                </Button>
                <Button size="iconSm" variant="ghost" onClick={() => setConfirm(false)} aria-label="Cancel delete">
                  <X className="h-4 w-4" />
                </Button>
              </>
            ) : (
              <Button size="iconSm" variant="ghost" onClick={() => setConfirm(true)} aria-label="Delete entry">
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}
      </div>
      {editing ? (
        <div className="flex flex-col gap-2">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={10000} autoFocus aria-label="Edit entry" />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => save.mutate()} disabled={!text.trim()} loading={save.isPending}>
              Save
            </Button>
          </div>
        </div>
      ) : (
        <p className={cn('whitespace-pre-line leading-relaxed', entry.kind === 'gratitude' && 'font-display italic')}>{entry.content}</p>
      )}
    </motion.li>
  );
}

const Journal = forwardRef<JournalHandle, { day: DiaryDay; tz: string }>(function Journal({ day, tz }, ref) {
  return (
    <Card>
      <CardHeader title="Journal" icon={<Pencil className="h-5 w-5" />} subtitle="Your own words — always kept exactly as you wrote them." />
      {day.entries.length > 0 && (
        <ul className="mb-4 flex flex-col gap-3">
          {day.entries.map((e) => (
            <EntryItem key={e.id} entry={e} tz={tz} />
          ))}
        </ul>
      )}
      <Composer ref={ref} date={day.date} entries={day.entries} />
    </Card>
  );
});

// ---------------- Day view ----------------
export function DayView({ date, focusComposer }: { date: string; focusComposer: boolean }) {
  const tz = useTimeZone();
  const today = useToday();
  const journalRef = useRef<JournalHandle>(null);
  const q = useQuery({ queryKey: qk.diary(date), queryFn: () => api.get<DiaryDay>(`/diary/day/${date}`) });

  useEffect(() => {
    if (focusComposer && q.data) journalRef.current?.focus();
  }, [focusComposer, q.data]);

  if (q.isLoading)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-12" />
        <Skeleton className="h-96" />
      </div>
    );
  if (q.error || !q.data) return <ErrorNote error={q.error ?? new Error('Could not load this day')} />;
  const day = q.data;

  // Top to bottom: how the day went (the thread), its photos if any, then your own words.
  return (
    <div className="flex flex-col gap-5">
      <DayThread day={day} tz={tz} isToday={date === today} />
      <PolaroidWall photos={day.photos} date={day.date} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
        <Journal ref={journalRef} day={day} tz={tz} />
        <div className="flex min-w-0 flex-col gap-5">
          <SummaryCard day={day} tz={tz} />
          {day.photos.length === 0 && (
            <Link to={`/journal/photos?upload=1&date=${day.date}`} className="flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border px-4 py-4 text-sm font-semibold text-muted hover:border-primary hover:text-primary">
              <Images className="h-4 w-4" /> Add a photo to this day
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
