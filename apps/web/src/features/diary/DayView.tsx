import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bot,
  Check,
  Droplets,
  Eye,
  EyeOff,
  HeartPulse,
  Images,
  ListChecks,
  Mic,
  MicOff,
  Moon,
  Pencil,
  Pill,
  RefreshCw,
  Repeat,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type { DailySummary, DiaryDay, DiaryEntry, TimelineItem } from '@lp/shared';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtDuration, fmtTime, useTimeZone } from '@/lib/dates';
import { useInvalidate, qk } from '@/hooks/useMe';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorNote, Input, Skeleton, Textarea } from '@/components/ui';
import { cn } from '@/lib/cn';
import { Lightbox } from '@/features/memories/Lightbox';
import { ENTRY_KINDS, MOOD_EMOJI, MOOD_LABEL, SOURCE_META, entryKindMeta, type EntryKind } from './diaryMeta';
import { useSpeech } from './useSpeech';

// ---------------- Stats ----------------
function StatChip({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-border bg-surface px-3 py-2.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white" style={{ background: tone }}>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
        <p className="stat truncate text-sm font-bold">{value}</p>
      </div>
    </div>
  );
}

function StatsRow({ day }: { day: DiaryDay }) {
  const s = day.stats;
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
      <StatChip icon={<Droplets className="h-4 w-4" />} label="Water" value={`${(s.waterMl / 1000).toFixed(1)} / ${(s.waterGoalMl / 1000).toFixed(1)} L`} tone="var(--c4)" />
      <StatChip icon={<Moon className="h-4 w-4" />} label="Sleep" value={s.sleepMinutes ? `${fmtDuration(s.sleepMinutes)}${s.sleepQuality ? ` · ${s.sleepQuality}/5` : ''}` : 'Not logged'} tone="var(--c5)" />
      <StatChip icon={<ListChecks className="h-4 w-4" />} label="Tasks" value={`${s.tasksCompleted} done · ${s.tasksPending} open`} tone="var(--success)" />
      <StatChip icon={<Repeat className="h-4 w-4" />} label="Habits" value={s.habitsScheduled ? `${s.habitsDone} / ${s.habitsScheduled}` : `${s.habitsDone}`} tone="var(--accent)" />
      <StatChip icon={<Pill className="h-4 w-4" />} label="Medicines" value={s.medicinesTaken || s.medicinesSkipped ? `${s.medicinesTaken} taken${s.medicinesSkipped ? ` · ${s.medicinesSkipped} skipped` : ''}` : '—'} tone="var(--c2)" />
      <StatChip
        icon={s.mood ? <span className="text-base leading-none">{MOOD_EMOJI[s.mood]}</span> : <HeartPulse className="h-4 w-4" />}
        label="Mood · Photos"
        value={`${s.mood ? MOOD_LABEL[s.mood] : '—'} · ${s.photos}`}
        tone="var(--accent-2)"
      />
    </div>
  );
}

// ---------------- Timeline ----------------
function TimelineRow({ item, date, tz, index }: { item: TimelineItem; date: string; tz: string; index: number }) {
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
      className={cn('group relative flex gap-3 pb-5 pl-1', item.hidden && 'opacity-50')}
    >
      <div className="flex w-16 shrink-0 flex-col items-end pt-2">
        <span className="stat text-xs font-bold text-muted">{item.at ? fmtTime(item.at, tz) : 'All day'}</span>
      </div>
      <div className="relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-2xl text-white shadow-md ring-4 ring-bg" style={{ background: meta.color }}>
        <Icon className="h-[18px] w-[18px]" aria-hidden />
      </div>
      <div className={cn('min-w-0 flex-1 rounded-2xl border border-border bg-surface px-3.5 py-2.5', !auto && 'border-primary/40 bg-primary-soft')}>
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
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-snug">{item.label}</p>
              {item.detail && <p className="mt-0.5 text-xs capitalize text-muted">{item.detail}</p>}
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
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
            {item.thumbUrl && <img src={item.thumbUrl} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-xl object-cover" />}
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

function Timeline({ day, tz }: { day: DiaryDay; tz: string }) {
  const [showHidden, setShowHidden] = useState(false);
  const hiddenCount = day.timeline.filter((t) => t.hidden).length;
  const items = day.timeline.filter((t) => showHidden || !t.hidden);
  return (
    <Card>
      <CardHeader
        title={<span className="text-gradient text-xl font-extrabold">My Day – {fmtDate(day.date, { month: 'long', day: 'numeric' })}</span>}
        subtitle="Built only from what you recorded — nothing is invented."
        action={
          hiddenCount > 0 ? (
            <Button size="sm" variant="ghost" onClick={() => setShowHidden((v) => !v)} aria-pressed={showHidden}>
              {showHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} {showHidden ? 'Hide hidden' : `Show hidden (${hiddenCount})`}
            </Button>
          ) : undefined
        }
      />
      {items.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="A blank page, full of possibility"
          text="Log water or sleep, complete a task, add a photo or write a note below — your day will appear here automatically."
        />
      ) : (
        <ol className="relative" aria-label="Timeline of the day">
          <span aria-hidden className="absolute bottom-6 left-[calc(6.25rem-1px)] top-3 w-0.5 rounded-full" style={{ background: 'linear-gradient(var(--c1), var(--c3), var(--c5))', opacity: 0.45 }} />
          <AnimatePresence initial>
            {items.map((item, i) => (
              <TimelineRow key={item.key} item={item} index={i} date={day.date} tz={tz} />
            ))}
          </AnimatePresence>
        </ol>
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
      <div aria-hidden className="hero-gradient pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full opacity-20 blur-2xl" />
      <CardHeader
        title="Daily summary"
        icon={<Wand2 className="h-5 w-5" />}
        subtitle={s ? `Generated ${fmtDateTime(s.generatedAt, tz)}` : 'A friendly recap of your day'}
        action={s ? <Badge tone={s.generator === 'ai' ? 'primary' : 'default'}>{s.generator === 'ai' ? <><Sparkles className="h-3 w-3" /> AI summary</> : <><Bot className="h-3 w-3" /> Auto summary</>}</Badge> : undefined}
      />
      {s?.stale && (
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning" role="status">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Out of date — your records changed since this summary was written.</span>
        </div>
      )}
      {s ? (
        <div className="whitespace-pre-line text-[15px] leading-relaxed">{s.content}</div>
      ) : (
        <p className="text-sm text-muted">{hasRecords ? 'Generate a summary to see your day told as a story.' : 'Once you record something today, I can write a summary for you.'}</p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant={s?.stale || !s ? 'gradient' : 'outline'} onClick={() => gen.mutate()} loading={gen.isPending} disabled={!hasRecords && !s}>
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

const Composer = forwardRef<JournalHandle, { date: string }>(function Composer({ date }, ref) {
  const invalidate = useInvalidate();
  const [kind, setKind] = useState<EntryKind>('journal');
  const [content, setContent] = useState('');
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => ({
    focus: () => {
      wrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => areaRef.current?.focus(), 250);
    },
  }));
  const speech = useSpeech((text) => setContent((c) => (c ? `${c.trimEnd()} ${text}` : text.charAt(0).toUpperCase() + text.slice(1))));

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
    kind === 'gratitude' ? 'Today I am grateful for…' : kind === 'note' ? 'A quick note to remember…' : kind === 'voice_note' ? 'Tap the mic and speak — your words appear here.' : 'How was your day? What made you smile?';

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
            {k.emoji} {k.label}
          </button>
        ))}
      </div>
      <div className="relative">
        <Textarea
          ref={areaRef}
          value={content + (speech.interim ? ` ${speech.interim}` : '')}
          onChange={(e) => setContent(e.target.value)}
          placeholder={placeholder}
          maxLength={10000}
          className="min-h-28 bg-surface pr-14"
          aria-label="Diary entry"
        />
        {kind === 'voice_note' && speech.supported && (
          <button
            type="button"
            onClick={() => (speech.listening ? speech.stop() : speech.start())}
            className={cn('absolute bottom-3 right-3 grid h-11 w-11 cursor-pointer place-items-center rounded-full text-white shadow-lg', speech.listening ? 'bg-danger' : 'hero-gradient')}
            aria-label={speech.listening ? 'Stop dictation' : 'Start dictation'}
            aria-pressed={speech.listening}
          >
            {speech.listening && <motion.span className="absolute inset-0 rounded-full bg-danger" animate={{ scale: [1, 1.5], opacity: [0.6, 0] }} transition={{ duration: 1.2, repeat: Infinity }} />}
            {speech.listening ? <MicOff className="relative h-5 w-5" /> : <Mic className="relative h-5 w-5" />}
          </button>
        )}
      </div>
      {kind === 'voice_note' && (
        <p className={cn('mt-2 text-xs', speech.error ? 'text-danger' : 'text-muted')} role={speech.error ? 'alert' : undefined}>
          {!speech.supported
            ? "Voice dictation isn't supported in this browser — you can type your note instead (or use your keyboard's dictation)."
            : speech.error ?? (speech.listening ? '🎙️ Listening… speak naturally, tap the mic to stop.' : 'Tap the mic to dictate. Your audio is processed by your browser.')}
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
            {meta.emoji} {meta.label}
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
      <Composer ref={ref} date={day.date} />
      {day.entries.length > 0 && (
        <ul className="mt-4 flex flex-col gap-3">
          {day.entries.map((e) => (
            <EntryItem key={e.id} entry={e} tz={tz} />
          ))}
        </ul>
      )}
    </Card>
  );
});

// ---------------- Photos ----------------
function PhotoStrip({ day }: { day: DiaryDay }) {
  const [index, setIndex] = useState<number | null>(null);
  return (
    <Card>
      <CardHeader
        title="Memories"
        icon={<Images className="h-5 w-5" />}
        action={
          <Link to={`/memories?upload=1&date=${day.date}`} className="text-sm font-semibold text-primary hover:underline">
            + Add photo
          </Link>
        }
      />
      {day.photos.length === 0 ? (
        <p className="text-sm text-muted">No photos for this day yet.</p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {day.photos.map((p, i) => (
            <button key={p.id} onClick={() => setIndex(i)} className="aspect-square cursor-pointer overflow-hidden rounded-xl border border-border" aria-label={`Open photo${p.caption ? `: ${p.caption}` : ''}`}>
              <img src={p.thumbUrl} alt={p.caption ?? ''} loading="lazy" className="h-full w-full object-cover transition hover:scale-105" />
            </button>
          ))}
        </div>
      )}
      <Lightbox photos={day.photos} index={index} onIndex={setIndex} onClose={() => setIndex(null)} />
    </Card>
  );
}

// ---------------- Day view ----------------
export function DayView({ date, focusComposer }: { date: string; focusComposer: boolean }) {
  const tz = useTimeZone();
  const journalRef = useRef<JournalHandle>(null);
  const q = useQuery({ queryKey: qk.diary(date), queryFn: () => api.get<DiaryDay>(`/diary/day/${date}`) });

  useEffect(() => {
    if (focusComposer && q.data) journalRef.current?.focus();
  }, [focusComposer, q.data]);

  if (q.isLoading)
    return (
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  if (q.error || !q.data) return <ErrorNote error={q.error ?? new Error('Could not load this day')} />;
  const day = q.data;

  return (
    <div className="flex flex-col gap-5">
      <StatsRow day={day} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Timeline day={day} tz={tz} />
          <Journal ref={journalRef} day={day} tz={tz} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <SummaryCard day={day} tz={tz} />
          <PhotoStrip day={day} />
        </div>
      </div>
    </div>
  );
}
