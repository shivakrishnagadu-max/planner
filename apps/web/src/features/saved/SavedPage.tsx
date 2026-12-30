/**
 * Saved to try (top-level sidebar section, /saved; old /plan/saved redirects here). Paste or share a link (an Instagram reel, a YouTube video, a blog post…) or
 * just write an idea, add your own note ("try this on Monday evening") and tags. When you're ready
 * it becomes a task; Plan My Day, Today and the assistant suggest what fits a day.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Bookmark, CalendarPlus, Check, ClipboardPaste, ExternalLink, Lightbulb, Pencil, Plus, Sun, Trash2, Undo2, X } from 'lucide-react';
import { toast } from 'sonner';
import { IDEA_TAGS, extractUrl, siteOf, tryWhen, type LinkPreview, type SavedItem } from '@lp/shared';
import { api } from '@/lib/api';
import { useInvalidate } from '@/hooks/useMe';
import { addDays, fmtDate, useTimeZone, useToday } from '@/lib/dates';
import { Button, Card, PageHeader, EmptyState, ErrorNote, Input, Modal, Skeleton, Textarea } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useDebounced } from '../calendar/utils';
import { IdeaThumb, SiteBadge, useAddIdeaToTasks, whenLabel } from './IdeaParts';

type Status = 'to_try' | 'planned' | 'tried';
const STATUS_LABEL: Record<Status, string> = { to_try: 'To try', planned: 'Planned', tried: 'Tried' };

interface Draft {
  url: string;
  title: string;
  note: string;
  tags: string[];
  /** undefined = follow the note; null = any day. */
  tryOn?: string | null;
  tryAt?: string | null;
}

// ---------------------------------------------------------------- the form (new and edit)
function IdeaForm({ initial, item, onDone, autoFocus }: { initial?: Partial<Draft>; item?: SavedItem; onDone: () => void; autoFocus?: boolean }) {
  const tz = useTimeZone();
  const today = useToday();
  const invalidate = useInvalidate();
  const [d, setD] = useState<Draft>({
    url: item?.url ?? initial?.url ?? '',
    title: item?.title ?? initial?.title ?? '',
    note: item?.note ?? initial?.note ?? '',
    tags: item?.tags ?? initial?.tags ?? [],
    tryOn: item ? item.tryOn : undefined,
    tryAt: item ? item.tryAt : undefined,
  });
  const [tagDraft, setTagDraft] = useState('');
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const url = extractUrl(d.url) ?? '';
  const debounced = useDebounced(url, 500);
  const preview = useQuery({
    queryKey: ['saved-preview', debounced],
    queryFn: () => api.post<LinkPreview>('/saved/preview', { url: debounced }),
    enabled: Boolean(debounced) && debounced !== item?.url,
    staleTime: 10 * 60_000,
  });
  const p = preview.data;
  // What the note says about when (shown live; you can change it).
  const fromNote = useMemo(() => tryWhen(d.note, { now: new Date(), timeZone: tz }), [d.note, tz]);
  const tryOn = d.tryOn !== undefined ? d.tryOn : (fromNote?.date ?? null);
  const tryAt = d.tryAt !== undefined ? d.tryAt : (fromNote?.time ?? null);

  const save = useMutation({
    mutationFn: () => {
      const body = { url: url || null, title: d.title.trim() || null, note: d.note.trim() || null, tags: d.tags, tryOn, tryAt };
      return item ? api.put<SavedItem>(`/saved/${item.id}`, body) : api.post<SavedItem>('/saved', body);
    },
    onSuccess: (s) => {
      invalidate(['saved']);
      toast.success(item ? 'Saved' : `Saved “${s.title}”${s.tryOn ? ` to try on ${fmtDate(s.tryOn, { weekday: 'short', day: 'numeric', month: 'short' })}` : ' to try'}`);
      onDone();
    },
  });

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const u = extractUrl(text);
      if (!u) return toast.error('No link on the clipboard');
      set({ url: u, note: d.note || text.replace(u, '').trim() });
    } catch {
      toast.error('Paste with a long-press or Ctrl+V instead');
    }
  };
  const addTag = (t: string) => {
    const v = t.trim().replace(/^#/, '');
    if (v && !d.tags.some((x) => x.toLowerCase() === v.toLowerCase()) && d.tags.length < 10) set({ tags: [...d.tags, v] });
    setTagDraft('');
  };
  const toggleTag = (t: string) => (d.tags.some((x) => x.toLowerCase() === t.toLowerCase()) ? set({ tags: d.tags.filter((x) => x.toLowerCase() !== t.toLowerCase()) }) : addTag(t));

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!url && !d.title.trim() && !d.note.trim()) return toast.error('Add a link, a title or a note');
        save.mutate();
      }}
    >
      <div className="flex gap-2">
        <Input
          value={d.url}
          onChange={(e) => {
            const v = e.target.value;
            const u = extractUrl(v);
            // Pasting a whole shared message: keep the link here and the words as the note.
            if (u && v.trim() !== u && !d.note) set({ url: u, note: v.replace(u, ' ').replace(/\s{2,}/g, ' ').trim() });
            else set({ url: v });
          }}
          placeholder="Paste a link: Instagram, YouTube, a blog…"
          aria-label="Link"
          inputMode="url"
          autoFocus={autoFocus}
        />
        <Button type="button" variant="outline" size="icon" onClick={paste} aria-label="Paste link from clipboard" title="Paste">
          <ClipboardPaste className="h-4 w-4" />
        </Button>
      </div>
      {url && (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-2/60 p-2">
          <IdeaThumb item={{ thumbnailUrl: p?.thumbnailUrl ?? item?.thumbnailUrl ?? null, site: siteOf(url), title: d.title }} className="h-14 w-14 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <SiteBadge site={siteOf(url)} />
              <span className="truncate text-[11px] text-muted">{preview.isFetching ? 'Looking at the link…' : (p?.siteName ?? '')}</span>
            </div>
            <input
              value={d.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder={p?.title ?? 'Title (optional)'}
              maxLength={200}
              aria-label="Title"
              className="w-full truncate bg-transparent text-sm font-semibold outline-none placeholder:font-normal placeholder:text-muted"
            />
          </div>
        </div>
      )}
      {!url && <Input value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="Or a title for an idea, e.g. Bake banana bread" maxLength={200} aria-label="Title" />}
      <Textarea value={d.note} onChange={(e) => set({ note: e.target.value })} rows={2} maxLength={2000} placeholder="Your note, e.g. Try this on Monday evening" aria-label="Note" />

      {/* When: read from the note, editable */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs font-semibold text-muted">Try on</span>
        {[
          { label: 'Any day', on: !tryOn, click: () => set({ tryOn: null, tryAt: null }) },
          { label: 'Today', on: tryOn === today, click: () => set({ tryOn: today }) },
          { label: 'Tomorrow', on: tryOn === addDays(today, 1), click: () => set({ tryOn: addDays(today, 1) }) },
        ].map((c) => (
          <button key={c.label} type="button" onClick={c.click} className={cn('cursor-pointer rounded-full border px-2.5 py-1 text-xs font-semibold', c.on ? 'border-primary bg-primary-soft' : 'border-border hover:bg-surface-2')}>
            {c.label}
          </button>
        ))}
        <input type="date" value={tryOn ?? ''} onChange={(e) => set({ tryOn: e.target.value || null })} aria-label="Day to try it" className="h-8 rounded-lg border border-border bg-surface px-2 text-xs" />
        <input type="time" value={tryAt ?? ''} onChange={(e) => set({ tryAt: e.target.value || null })} aria-label="Time to try it" className="h-8 rounded-lg border border-border bg-surface px-2 text-xs" />
        {fromNote && d.tryOn === undefined && <span className="text-[11px] text-primary">from your note: “{fromNote.text}”</span>}
      </div>

      {/* Tags */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[...new Set([...IDEA_TAGS, ...d.tags])].map((t) => {
          const on = d.tags.some((x) => x.toLowerCase() === t.toLowerCase());
          return (
            <button key={t} type="button" aria-pressed={on} onClick={() => toggleTag(t)} className={cn('cursor-pointer rounded-full border px-2.5 py-0.5 text-xs font-semibold', on ? 'border-primary bg-primary text-on-primary' : 'border-border text-muted hover:text-text')}>
              #{t}
            </button>
          );
        })}
        <input
          value={tagDraft}
          onChange={(e) => setTagDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              addTag(tagDraft);
            }
          }}
          onBlur={() => tagDraft && addTag(tagDraft)}
          placeholder="+ your own tag"
          maxLength={30}
          aria-label="Add a tag"
          className="h-7 w-28 rounded-full border border-dashed border-border bg-transparent px-2.5 text-xs outline-none focus:border-primary"
        />
      </div>
      <ErrorNote error={save.error} />
      <div className="flex justify-end gap-2">
        {item && (
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={save.isPending}>
          <Check className="h-4 w-4" /> {item ? 'Save' : 'Save to try'}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- one idea
function IdeaCard({ item, onEdit }: { item: SavedItem; onEdit: () => void }) {
  const today = useToday();
  const invalidate = useInvalidate();
  const [picking, setPicking] = useState(false);
  const add = useAddIdeaToTasks(() => setPicking(false));
  const patch = useMutation({
    mutationFn: (body: Partial<SavedItem>) => api.put<SavedItem>(`/saved/${item.id}`, body),
    onSuccess: (_s, body) => {
      invalidate(['saved'], ['tasks']);
      if (body.status === 'tried') toast.success(`Tried “${item.title}” 🎉`);
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const remove = useMutation({ mutationFn: () => api.del(`/saved/${item.id}`), onSuccess: () => invalidate(['saved']), onError: (e) => toast.error((e as Error).message) });
  const soon = item.tryOn && item.tryOn >= today && item.tryOn <= addDays(today, 6);
  const missed = item.status === 'to_try' && item.tryOn && item.tryOn < today;

  return (
    <motion.li layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} className={cn('card flex flex-col overflow-hidden p-0', item.status === 'tried' && 'opacity-75')}>
      <div className="flex gap-3 p-3">
        {item.url ? (
          <a href={item.url} target="_blank" rel="noopener noreferrer" className="shrink-0" aria-label={`Open ${item.title}`}>
            <IdeaThumb item={item} className="h-20 w-20 rounded-xl" />
          </a>
        ) : (
          <IdeaThumb item={item} className="h-20 w-20 shrink-0 rounded-xl" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <SiteBadge site={item.site} />
            <span className={cn('rounded-full px-1.5 py-px text-[10px] font-semibold', soon ? 'bg-primary-soft text-primary' : missed ? 'bg-accent-2/15 text-text' : 'bg-surface-2 text-muted')}>
              {item.status === 'tried' ? `Tried${item.doneAt ? ` ${fmtDate(item.doneAt.slice(0, 10), { day: 'numeric', month: 'short' })}` : ''}` : missed ? `Missed ${whenLabel(item.tryOn, null)}` : whenLabel(item.tryOn, item.tryAt)}
            </span>
          </div>
          <h3 className={cn('mt-1 line-clamp-2 text-sm font-bold leading-snug', item.status === 'tried' && 'line-through decoration-1')}>
            {item.url ? (
              <a href={item.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {item.title}
              </a>
            ) : (
              item.title
            )}
          </h3>
          {item.note && <p className="mt-0.5 line-clamp-2 text-xs text-muted">{item.note}</p>}
          {item.tags.length > 0 && <p className="mt-1 truncate text-[11px] font-semibold text-primary">{item.tags.map((t) => `#${t}`).join(' ')}</p>}
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-1 border-t border-border px-2 py-1.5">
        {item.status === 'to_try' && !picking && (
          <Button size="sm" variant="soft" className="h-8" loading={add.isPending} onClick={() => (item.tryOn && item.tryOn >= today ? add.mutate({ id: item.id }) : setPicking(true))}>
            <CalendarPlus className="h-3.5 w-3.5" /> {item.tryOn && item.tryOn >= today ? `Add to tasks · ${item.tryOn === today ? 'today' : fmtDate(item.tryOn, { weekday: 'short' })}` : 'Add to tasks'}
          </Button>
        )}
        {picking && (
          <div className="flex flex-wrap items-center gap-1">
            <Button size="sm" variant="soft" className="h-8" onClick={() => add.mutate({ id: item.id, date: today })} loading={add.isPending}>
              <Sun className="h-3.5 w-3.5" /> Today
            </Button>
            <Button size="sm" variant="ghost" className="h-8" onClick={() => add.mutate({ id: item.id, date: addDays(today, 1) })}>
              Tomorrow
            </Button>
            <input type="date" min={today} aria-label="Pick a day" onChange={(e) => e.target.value && add.mutate({ id: item.id, date: e.target.value })} className="h-8 rounded-lg border border-border bg-surface px-2 text-xs" />
            <button onClick={() => setPicking(false)} aria-label="Cancel" className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted hover:text-text">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {item.status === 'planned' && item.task && (
          <span className="px-2 text-xs text-muted">In your tasks{item.task.dueAt ? ` · ${fmtDate(item.task.dueAt.slice(0, 10), { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}</span>
        )}
        <span className="flex-1" />
        {item.status !== 'tried' ? (
          <Button size="sm" variant="ghost" className="h-8" onClick={() => patch.mutate({ status: 'tried' })} aria-label={`Tried ${item.title}`}>
            <Check className="h-3.5 w-3.5" /> Tried it
          </Button>
        ) : (
          <Button size="sm" variant="ghost" className="h-8" onClick={() => patch.mutate({ status: 'to_try' })} aria-label={`Try ${item.title} again`}>
            <Undo2 className="h-3.5 w-3.5" /> Again
          </Button>
        )}
        {item.url && (
          <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label="Open link" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:text-text">
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
        <button onClick={onEdit} aria-label={`Edit ${item.title}`} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted hover:text-text">
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button onClick={() => confirm(`Remove “${item.title}”?`) && remove.mutate()} aria-label={`Remove ${item.title}`} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted hover:text-danger">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </motion.li>
  );
}

// ---------------------------------------------------------------- page
export default function SavedPage() {
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState<Status>('to_try');
  const [tag, setTag] = useState<string | null>(null);
  const [editing, setEditing] = useState<SavedItem | null>(null);
  const [formKey, setFormKey] = useState(0);
  const formRef = useRef<HTMLDivElement>(null);
  const q = useQuery({ queryKey: ['saved'], queryFn: () => api.get<SavedItem[]>('/saved') });

  // Shared from another app (/share → here), or "?add=1&url=…&text=…".
  const shared = useMemo(() => {
    if (params.get('add') !== '1') return null;
    const text = params.get('text') ?? '';
    const title = (params.get('title') ?? '').trim();
    const url = extractUrl(params.get('url')) ?? extractUrl(text) ?? extractUrl(title) ?? '';
    const note = text.replace(url, ' ').replace(/\s{2,}/g, ' ').trim();
    // Apps put the page title in "title" (or nothing useful): use it as the title, not the note.
    return { url, note, title: title && !extractUrl(title) && title !== note ? title.slice(0, 200) : '' };
  }, [params]);
  // A new share fills a fresh form; clearing it (after saving) empties the form again.
  useEffect(() => {
    setFormKey((k) => k + 1);
    if (shared) formRef.current?.scrollIntoView({ block: 'start' });
  }, [shared]);

  const all = q.data ?? [];
  const counts = { to_try: 0, planned: 0, tried: 0 } as Record<Status, number>;
  for (const i of all) counts[i.status]++;
  const tags = [...new Set(all.flatMap((i) => i.tags.map((t) => t.toLowerCase())))].sort();
  const list = all
    .filter((i) => i.status === status && (!tag || i.tags.some((t) => t.toLowerCase() === tag)))
    // Soonest day first, then the rest newest first.
    .sort((a, b) => (a.tryOn && a.tryOn >= today ? a.tryOn : '9').localeCompare(b.tryOn && b.tryOn >= today ? b.tryOn : '9') || b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="space-y-5">
      <PageHeader title="Saved to try" icon={<Bookmark className="h-6 w-6" strokeWidth={1.75} />} subtitle="Reels, links and ideas you saved — planned when you're ready" />
      <div ref={formRef} className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,25rem)_minmax(0,1fr)] xl:items-start">
        <Card>
          <div className="mb-3 flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary-soft text-primary">
              <Lightbulb className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold">Save something to try</h2>
              <p className="text-xs text-muted">A reel, a video, a recipe, a place: add a note and a day, and it'll be suggested when you plan.</p>
            </div>
          </div>
          <IdeaForm
            key={formKey}
            initial={shared ?? undefined}
            autoFocus={Boolean(shared)}
            onDone={() => {
              if (shared) setParams({}, { replace: true });
              else setFormKey((k) => k + 1);
              setStatus('to_try');
            }}
          />
          <p className="mt-3 text-[11px] text-muted">
            On Android, install the planner from Chrome's menu (Add to home screen) and it appears in the Share menu of Instagram, YouTube and other apps. On iPhone, copy the link and tap
            <ClipboardPaste className="mx-1 inline h-3 w-3" />.
          </p>
        </Card>

        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div role="tablist" aria-label="Status" className="flex gap-1 rounded-xl border border-border bg-surface-2 p-1">
              {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
                <button key={s} role="tab" aria-selected={status === s} onClick={() => setStatus(s)} className={cn('cursor-pointer rounded-lg px-3 py-1 text-sm font-semibold', status === s ? 'bg-primary text-on-primary' : 'text-muted hover:text-text')}>
                  {STATUS_LABEL[s]} <span className="opacity-70">{counts[s]}</span>
                </button>
              ))}
            </div>
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {tags.map((t) => (
                  <button key={t} onClick={() => setTag(tag === t ? null : t)} aria-pressed={tag === t} className={cn('cursor-pointer rounded-full border px-2 py-0.5 text-xs font-semibold', tag === t ? 'border-primary bg-primary-soft text-primary' : 'border-border text-muted hover:text-text')}>
                    #{t}
                  </button>
                ))}
              </div>
            )}
          </div>
          <ErrorNote error={q.error} />
          {q.isLoading ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-36" />
              ))}
            </div>
          ) : list.length ? (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              <AnimatePresence initial={false}>
                {list.map((i) => (
                  <IdeaCard key={i.id} item={i} onEdit={() => setEditing(i)} />
                ))}
              </AnimatePresence>
            </ul>
          ) : (
            <Card>
              <EmptyState
                icon={<Lightbulb className="h-6 w-6" />}
                title={status === 'to_try' ? (all.length ? 'Nothing waiting here' : 'Nothing saved yet') : status === 'planned' ? 'Nothing planned yet' : 'Nothing tried yet'}
                text={status === 'to_try' ? 'Saw a recipe, a workout or a place you want to try? Paste the link on the left.' : status === 'planned' ? '“Add to tasks” on an idea puts it on your day.' : 'Ideas you try show up here.'}
                action={
                  status !== 'to_try' ? undefined : (
                    <Button variant="soft" onClick={() => formRef.current?.querySelector('input')?.focus()}>
                      <Plus className="h-4 w-4" /> Save one
                    </Button>
                  )
                }
              />
            </Card>
          )}
        </div>
      </div>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title="Edit saved idea">
        {editing && <IdeaForm item={editing} onDone={() => setEditing(null)} />}
      </Modal>
    </div>
  );
}
