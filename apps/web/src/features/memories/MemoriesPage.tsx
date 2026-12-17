import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { CalendarHeart, Images, Pin, Plus, Search, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import type { Photo } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { fmtDate, useToday } from '@/lib/dates';
import { useInvalidate, qk } from '@/hooks/useMe';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorNote, Input, Modal, PageHeader, Skeleton, Switch } from '@/components/ui';
import { cn } from '@/lib/cn';
import { PHOTO_CATEGORIES, categoryMeta } from './photoMeta';
import { UploadDialog, EditPhotoDialog } from './PhotoDialogs';
import { Lightbox } from './Lightbox';
import { useDebounced } from './useDebounced';

const PAGE_SIZE = 40;

function PhotoTile({ photo, onOpen, index }: { photo: Photo; onOpen: () => void; index: number }) {
  const cat = categoryMeta(photo.category);
  return (
    <motion.button
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 12) * 0.03 }}
      onClick={onOpen}
      className="group relative mb-3 block w-full cursor-pointer break-inside-avoid overflow-hidden rounded-2xl border border-border bg-surface-2 text-left shadow-sm focus-visible:outline-offset-4"
      aria-label={`Open photo${photo.caption ? `: ${photo.caption}` : ''} from ${fmtDate(photo.takenOn)}`}
    >
      <img
        src={photo.thumbUrl}
        alt={photo.caption ?? ''}
        loading="lazy"
        decoding="async"
        className="w-full object-cover transition duration-500 group-hover:scale-105"
        style={{ aspectRatio: photo.width && photo.height ? `${photo.width} / ${photo.height}` : '1 / 1' }}
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-transparent opacity-90" />
      {photo.pinned && (
        <span className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-white/90 text-primary shadow" aria-label="Pinned">
          <Pin className="h-3.5 w-3.5" />
        </span>
      )}
      <div className="absolute inset-x-0 bottom-0 p-3 text-white">
        {photo.caption && <p className="line-clamp-2 text-sm font-semibold [text-shadow:0_1px_3px_rgba(0,0,0,.5)]">{photo.caption}</p>}
        <p className="text-[11px] opacity-90">
          {cat.emoji} {fmtDate(photo.takenOn, { day: 'numeric', month: 'short', year: 'numeric' })}
        </p>
      </div>
    </motion.button>
  );
}

export default function MemoriesPage() {
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const invalidate = useInvalidate();

  const [category, setCategory] = useState<string>('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const filtersActive = Boolean(category || pinnedOnly || from || to || q);

  const [lightbox, setLightbox] = useState<{ list: Photo[]; index: number } | null>(null);
  const [editing, setEditing] = useState<Photo | null>(null);
  const [deleting, setDeleting] = useState<Photo | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const uploadOpen = params.get('upload') === '1';
  const uploadDate = params.get('date') ?? undefined;
  const setUploadOpen = (open: boolean) => {
    const next = new URLSearchParams(params);
    if (open) next.set('upload', '1');
    else {
      next.delete('upload');
      next.delete('date');
    }
    setParams(next, { replace: true });
  };

  const filterKey = { category, pinnedOnly, from, to, q };
  const gallery = useInfiniteQuery({
    queryKey: qk.photos({ ...filterKey, kind: 'gallery' }),
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      api.getEnvelope<Photo[]>(
        `/photos${qs({ category: category || undefined, pinned: pinnedOnly ? 'true' : undefined, from: from || undefined, to: to || undefined, q: q.length >= 1 ? q : undefined, page: pageParam, pageSize: PAGE_SIZE })}`,
      ),
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.data.length, 0);
      return loaded < (last.meta?.total ?? 0) ? all.length + 1 : undefined;
    },
    refetchOnWindowFocus: true, // SAS URLs are short-lived
  });
  const photos = useMemo(() => gallery.data?.pages.flatMap((p) => p.data) ?? [], [gallery.data]);
  const total = gallery.data?.pages[0]?.meta?.total ?? 0;

  const pinned = useQuery({
    queryKey: qk.photos({ kind: 'pinned' }),
    queryFn: () => api.get<Photo[]>(`/photos${qs({ pinned: 'true', pageSize: 12 })}`),
    enabled: !filtersActive,
  });
  const onThisDay = useQuery({
    queryKey: qk.photos({ kind: 'on-this-day', date: today }),
    queryFn: () => api.get<Photo[]>(`/photos/on-this-day${qs({ date: today })}`),
  });

  // ?photo=<id> deep link
  const photoParam = params.get('photo');
  useEffect(() => {
    if (!photoParam || lightbox) return;
    for (const list of [photos, pinned.data ?? [], onThisDay.data ?? []]) {
      const i = list.findIndex((p) => p.id === photoParam);
      if (i >= 0) return setLightbox({ list, index: i });
    }
  }, [photoParam, photos, pinned.data, onThisDay.data, lightbox]);

  const closeLightbox = useCallback(() => {
    setLightbox(null);
    if (params.get('photo')) {
      const next = new URLSearchParams(params);
      next.delete('photo');
      setParams(next, { replace: true });
    }
  }, [params, setParams]);
  const setIndex = useCallback((i: number) => setLightbox((l) => (l ? { ...l, index: i } : l)), []);

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.del(`/photos/${deleting.id}`);
      invalidate(['photos'], ['events']);
      toast.success('Photo deleted');
      setDeleting(null);
      closeLightbox();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDeleteBusy(false);
    }
  };

  const clearFilters = () => {
    setCategory('');
    setPinnedOnly(false);
    setFrom('');
    setTo('');
    setSearch('');
  };

  return (
    <div>
      <PageHeader
        title="Memories & Photos"
        subtitle="The moments worth keeping, safely stored and always yours."
        icon={<Images className="h-6 w-6" />}
        actions={
          <Button variant="gradient" onClick={() => setUploadOpen(true)}>
            <Plus className="h-4 w-4" /> Add memory
          </Button>
        }
      />

      {/* On this day */}
      {(onThisDay.data?.length ?? 0) > 0 && (
        <Card className="mb-6 overflow-hidden">
          <CardHeader title="On this day" subtitle={`Memories from ${fmtDate(today, { day: 'numeric', month: 'long' })} in past years`} icon={<CalendarHeart className="h-5 w-5" />} />
          <div className="scroll-thin -mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
            {onThisDay.data!.map((p, i) => (
              <button
                key={p.id}
                onClick={() => setLightbox({ list: onThisDay.data!, index: i })}
                className="relative h-36 w-36 shrink-0 cursor-pointer overflow-hidden rounded-2xl border border-border"
                aria-label={`Open memory from ${p.takenOn.slice(0, 4)}`}
              >
                <img src={p.thumbUrl} alt={p.caption ?? ''} loading="lazy" className="h-full w-full object-cover" />
                <span className="stat absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-xs font-bold text-white">{p.takenOn.slice(0, 4)}</span>
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* Pinned favourites */}
      {!filtersActive && (pinned.data?.length ?? 0) > 0 && (
        <section className="mb-8" aria-labelledby="pinned-h">
          <h2 id="pinned-h" className="mb-3 flex items-center gap-2 text-lg font-bold">
            <Pin className="h-4 w-4 text-primary" /> Pinned favourites
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {pinned.data!.map((p, i) => (
              <button
                key={p.id}
                onClick={() => setLightbox({ list: pinned.data!, index: i })}
                className="group relative aspect-square cursor-pointer overflow-hidden rounded-2xl border border-border shadow-sm"
                aria-label={`Open pinned photo${p.caption ? `: ${p.caption}` : ''}`}
              >
                <img src={p.thumbUrl} alt={p.caption ?? ''} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-110" />
                <div className="absolute inset-0 ring-2 ring-inset ring-transparent transition group-hover:ring-primary" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Filters */}
      <Card className="mb-5 p-4">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by category">
          <button
            onClick={() => setCategory('')}
            className={cn('cursor-pointer rounded-full border px-3 py-1.5 text-sm font-semibold transition', !category ? 'border-transparent bg-primary text-on-primary' : 'border-border bg-surface-2 text-muted hover:text-text')}
            aria-pressed={!category}
          >
            All
          </button>
          {PHOTO_CATEGORIES.map((c) => (
            <button
              key={c.value}
              onClick={() => setCategory(category === c.value ? '' : c.value)}
              aria-pressed={category === c.value}
              className={cn(
                'cursor-pointer rounded-full border px-3 py-1.5 text-sm font-semibold transition',
                category === c.value ? 'border-transparent bg-primary text-on-primary' : 'border-border bg-surface-2 text-muted hover:text-text',
              )}
            >
              {c.emoji} {c.label}
            </button>
          ))}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center">
          <label className="relative block">
            <span className="sr-only">Search captions</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search captions…" className="pl-9" />
          </label>
          <div className="flex items-center gap-2">
            <Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From date" className="sm:w-40" />
            <span className="text-muted">–</span>
            <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date" className="sm:w-40" />
          </div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Switch checked={pinnedOnly} onChange={setPinnedOnly} label="Pinned only" /> Pinned only
          </div>
          {filtersActive && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="h-4 w-4" /> Clear
            </Button>
          )}
        </div>
      </Card>

      {/* Gallery */}
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-bold">{filtersActive ? 'Matching memories' : 'All memories'}</h2>
        {total > 0 && <Badge tone="primary">{total} photo{total === 1 ? '' : 's'}</Badge>}
      </div>
      <ErrorNote error={gallery.error} />
      {gallery.isLoading ? (
        <div className="columns-2 gap-3 sm:columns-3 lg:columns-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className={cn('mb-3 w-full', i % 3 ? 'h-44' : 'h-64')} />
          ))}
        </div>
      ) : photos.length === 0 ? (
        <Card>
          <EmptyState
            icon={filtersActive ? <Search className="h-6 w-6" /> : <Sparkles className="h-6 w-6" />}
            title={filtersActive ? 'No memories match these filters' : 'Your gallery is waiting'}
            text={filtersActive ? 'Try a different category or date range.' : 'Upload your first photo — birthdays, trips, little everyday joys.'}
            action={
              filtersActive ? (
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : (
                <Button onClick={() => setUploadOpen(true)}>
                  <Plus className="h-4 w-4" /> Add your first memory
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <>
          <div className="columns-2 gap-3 sm:columns-3 lg:columns-4">
            {photos.map((p, i) => (
              <PhotoTile key={p.id} photo={p} index={i} onOpen={() => setLightbox({ list: photos, index: i })} />
            ))}
          </div>
          {gallery.hasNextPage && (
            <div className="mt-4 flex justify-center">
              <Button variant="outline" onClick={() => gallery.fetchNextPage()} loading={gallery.isFetchingNextPage}>
                Load more
              </Button>
            </div>
          )}
        </>
      )}

      <UploadDialog open={uploadOpen} onClose={() => setUploadOpen(false)} defaultDate={uploadDate} />
      <EditPhotoDialog photo={editing} onClose={() => setEditing(null)} />
      <Lightbox
        photos={lightbox?.list ?? []}
        index={lightbox?.index ?? null}
        onIndex={setIndex}
        onClose={closeLightbox}
        onEdit={(p) => {
          setLightbox(null);
          setEditing(p);
        }}
        onDelete={(p) => {
          closeLightbox();
          setDeleting(p);
        }}
      />
      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete this memory?"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Keep it
            </Button>
            <Button variant="danger" onClick={confirmDelete} loading={deleteBusy}>
              Delete photo
            </Button>
          </>
        }
      >
        <div className="flex items-center gap-3">
          {deleting && <img src={deleting.thumbUrl} alt="" className="h-16 w-16 rounded-xl object-cover" />}
          <p className="text-sm text-muted">The photo is removed from your gallery, calendar and diary. This can't be undone.</p>
        </div>
      </Modal>
    </div>
  );
}
