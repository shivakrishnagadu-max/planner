/** Small pieces shared by the Saved page, Today and Plan My Day. */
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { SITES, type SavedItem, type SiteKey } from '@lp/shared';
import { api } from '@/lib/api';
import { useInvalidate } from '@/hooks/useMe';
import { fmtDate } from '@/lib/dates';
import { cn } from '@/lib/cn';

export const site = (key: string | null | undefined) => (key && key in SITES ? SITES[key as SiteKey] : null);

export function SiteBadge({ site: key, className }: { site: string | null; className?: string }) {
  const s = site(key);
  if (!s) return null;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[10px] font-bold text-white', className)} style={{ background: s.color }}>
      {s.label}
    </span>
  );
}

/** The link's thumbnail, or a tile with the site's emoji when there isn't one (or it fails to load). */
export function IdeaThumb({ item, className }: { item: { thumbnailUrl: string | null; site: string | null; title: string }; className?: string }) {
  const [broken, setBroken] = useState(false);
  const s = site(item.site);
  if (item.thumbnailUrl && !broken)
    return <img src={item.thumbnailUrl} alt="" referrerPolicy="no-referrer" loading="lazy" onError={() => setBroken(true)} className={cn('object-cover', className)} />;
  return (
    <span aria-hidden className={cn('grid place-items-center text-2xl', className)} style={{ background: `color-mix(in srgb, ${s?.color ?? '#6366f1'} 16%, var(--surface-2))` }}>
      {s?.emoji ?? '💡'}
    </span>
  );
}

/** "Mon 28 Dec · 19:00" or "Any day". */
export function whenLabel(tryOn: string | null, tryAt: string | null) {
  if (!tryOn) return tryAt ? `Any day · ${tryAt}` : 'Any day';
  return `${fmtDate(tryOn, { weekday: 'short', day: 'numeric', month: 'short' })}${tryAt ? ` · ${tryAt}` : ''}`;
}

/** Turn an idea into a task (on its day, or the day given). */
export function useAddIdeaToTasks(onDone?: (item: SavedItem) => void) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (v: { id: string; date?: string; time?: string | null }) => api.post<SavedItem>(`/saved/${v.id}/task`, { date: v.date, time: v.time }),
    onSuccess: (item) => {
      invalidate(['saved'], ['tasks'], ['dashboard']);
      toast.success(`Added “Try: ${item.title}” to your tasks${item.tryOn ? ` for ${fmtDate(item.tryOn, { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}`);
      onDone?.(item);
    },
    onError: (e) => toast.error((e as Error).message),
  });
}
