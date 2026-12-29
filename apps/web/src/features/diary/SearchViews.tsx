import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { BookOpen, CalendarDays, History, Image as ImageIcon, Search, Sparkles } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { fmtDate } from '@/lib/dates';
import { Badge, Card, CardHeader, EmptyState, ErrorNote, Input, Skeleton } from '@/components/ui';
import { useDebounced } from '@/features/memories/useDebounced';
import { Lightbox } from '@/features/memories/Lightbox';
import { entryKindMeta, type OnThisDayData, type SearchHit } from './diaryMeta';

const HIT_META: Record<SearchHit['type'], { label: string; icon: typeof BookOpen }> = {
  entry: { label: 'Journal entries', icon: BookOpen },
  summary: { label: 'Summaries', icon: Sparkles },
  event: { label: 'Calendar events', icon: CalendarDays },
  photo: { label: 'Photos', icon: ImageIcon },
};

function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded bg-primary-soft px-0.5 text-primary">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

export function SearchView({ onOpenDay }: { onOpenDay: (d: string) => void }) {
  const [text, setText] = useState('');
  const q = useDebounced(text.trim());
  const res = useQuery({
    queryKey: ['diary', 'search', q],
    queryFn: () => api.get<SearchHit[]>(`/diary/search${qs({ q })}`),
    enabled: q.length >= 2,
  });
  const groups = useMemo(() => {
    const g = new Map<SearchHit['type'], SearchHit[]>();
    for (const h of res.data ?? []) g.set(h.type, [...(g.get(h.type) ?? []), h]);
    return [...g.entries()];
  }, [res.data]);

  return (
    <Card>
      <CardHeader title="Search your diary" icon={<Search className="h-5 w-5" />} subtitle="Journal entries, summaries, events and photo captions." />
      <label className="relative block">
        <span className="sr-only">Search keyword</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Try “beach”, “birthday” or “grateful”…" className="h-12 pl-9 text-base" autoFocus />
      </label>
      <div className="mt-5">
        {q.length < 2 ? (
          <p className="text-sm text-muted">Type at least two letters to search.</p>
        ) : res.isLoading ? (
          <div className="flex flex-col gap-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        ) : res.error ? (
          <ErrorNote error={res.error} />
        ) : groups.length === 0 ? (
          <EmptyState icon={<Search className="h-6 w-6" />} title={`Nothing found for “${q}”`} text="Try another word or a shorter phrase." />
        ) : (
          <div className="flex flex-col gap-6">
            {groups.map(([type, hits]) => {
              const M = HIT_META[type];
              return (
                <section key={type} aria-label={M.label}>
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-muted">
                    <M.icon className="h-4 w-4" /> {M.label} <Badge>{hits.length}</Badge>
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {hits.map((h, i) => (
                      <motion.li key={`${h.type}-${h.id}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                        <button onClick={() => onOpenDay(h.date)} className="w-full cursor-pointer rounded-2xl border border-border bg-surface-2 p-3 text-left transition hover:border-primary">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-semibold">
                              <Highlight text={h.title} q={q} />
                            </span>
                            <span className="shrink-0 text-xs text-muted">{fmtDate(h.date, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                          </div>
                          {h.snippet && (
                            <p className="mt-1 line-clamp-2 text-sm text-muted">
                              <Highlight text={h.snippet} q={q} />
                            </p>
                          )}
                        </button>
                      </motion.li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}

export function OnThisDayView({ date, onOpenDay }: { date: string; onOpenDay: (d: string) => void }) {
  const q = useQuery({ queryKey: ['diary', 'on-this-day', date], queryFn: () => api.get<OnThisDayData>(`/diary/on-this-day${qs({ date })}`) });
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);

  const years = useMemo(() => {
    if (!q.data) return [];
    const map = new Map<string, { entries: OnThisDayData['entries']; summaries: OnThisDayData['summaries']; photos: { idx: number; p: OnThisDayData['photos'][number] }[] }>();
    const get = (y: string) => {
      if (!map.has(y)) map.set(y, { entries: [], summaries: [], photos: [] });
      return map.get(y)!;
    };
    q.data.entries.forEach((e) => get(e.entryDate.slice(0, 4)).entries.push(e));
    q.data.summaries.forEach((s) => get(s.periodStart.slice(0, 4)).summaries.push(s));
    q.data.photos.forEach((p, idx) => get(p.takenOn.slice(0, 4)).photos.push({ idx, p }));
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [q.data]);

  if (q.isLoading) return <Skeleton className="h-72" />;
  if (q.error || !q.data) return <ErrorNote error={q.error ?? new Error('Could not load')} />;

  return (
    <Card>
      <CardHeader title={`On this day · ${fmtDate(date, { day: 'numeric', month: 'long' })}`} icon={<History className="h-5 w-5" />} subtitle="What you recorded on this date in earlier years." />
      {years.length === 0 ? (
        <EmptyState icon={<History className="h-6 w-6" />} title="No memories from this date yet" text="Keep writing — next year this page will bring today back to you." />
      ) : (
        <ol className="flex flex-col gap-6">
          {years.map(([year, g], i) => {
            const thisDay = `${year}-${date.slice(5)}`;
            const ago = Number(date.slice(0, 4)) - Number(year);
            return (
              <motion.li key={year} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }} className="relative border-l-2 border-border pl-5">
                <span className="hero-gradient absolute -left-[9px] top-1 h-4 w-4 rounded-full ring-4 ring-bg" aria-hidden />
                <button onClick={() => onOpenDay(thisDay)} className="cursor-pointer text-left">
                  <p className="text-gradient font-display text-2xl font-extrabold">{year}</p>
                  <p className="text-xs text-muted">
                    {ago} year{ago === 1 ? '' : 's'} ago · open that day →
                  </p>
                </button>
                {g.photos.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {g.photos.map(({ p, idx }) => (
                      <button key={p.id} onClick={() => setPhotoIndex(idx)} className="h-24 w-24 cursor-pointer overflow-hidden rounded-xl border border-border" aria-label={`Open photo from ${year}`}>
                        <img src={p.thumbUrl} alt={p.caption ?? ''} loading="lazy" className="h-full w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
                {g.entries.map((e) => (
                  <blockquote key={e.id} className="mt-3 rounded-2xl bg-surface-2 p-3 text-sm">
                    <span className="mb-1 block text-xs font-semibold text-muted">
                      {(() => { const M = entryKindMeta(e.kind); return <span className="inline-flex items-center gap-1"><M.icon className="h-3.5 w-3.5" strokeWidth={1.75} /> {M.label}</span>; })()}
                    </span>
                    {e.content}
                  </blockquote>
                ))}
                {g.summaries.map((s) => (
                  <p key={s.id} className="mt-3 line-clamp-4 rounded-2xl border border-border p-3 text-sm text-muted">
                    <Sparkles className="mr-1 inline h-3.5 w-3.5 text-primary" />
                    {s.content}
                  </p>
                ))}
              </motion.li>
            );
          })}
        </ol>
      )}
      <Lightbox photos={q.data.photos} index={photoIndex} onIndex={setPhotoIndex} onClose={() => setPhotoIndex(null)} />
    </Card>
  );
}
