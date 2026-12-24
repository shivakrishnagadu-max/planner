/**
 * "Saved to try": links (Instagram, YouTube, blogs, anything) and plain ideas, with your own note,
 * tags and an optional day to try them. These helpers are shared by the API, the web app and the
 * assistant's rule parser: no network, no AI.
 */
import { addDays, dayOfWeek, localDate } from './time';
import { findDate, findTime, type ParseContext } from './nlp';

export type SavedStatus = 'to_try' | 'planned' | 'tried';

export type SiteKey = 'instagram' | 'youtube' | 'facebook' | 'pinterest' | 'x' | 'reddit' | 'threads' | 'web';

export const SITES: Record<SiteKey, { label: string; color: string; emoji: string }> = {
  instagram: { label: 'Instagram', color: '#d62976', emoji: '📸' },
  youtube: { label: 'YouTube', color: '#ff0000', emoji: '▶️' },
  facebook: { label: 'Facebook', color: '#1877f2', emoji: '📘' },
  pinterest: { label: 'Pinterest', color: '#e60023', emoji: '📌' },
  x: { label: 'X', color: '#111111', emoji: '✖️' },
  reddit: { label: 'Reddit', color: '#ff4500', emoji: '👽' },
  threads: { label: 'Threads', color: '#111111', emoji: '🧵' },
  web: { label: 'Web', color: '#6366f1', emoji: '🔗' },
};

/** Suggested tags (you can type your own). */
export const IDEA_TAGS = ['recipe', 'workout', 'place', 'DIY', 'craft', 'read', 'watch', 'learn', 'gift', 'travel', 'music', 'kids'];

/** The first http(s) link in some text (shared text often wraps it: "Check this out https://…"). */
export function extractUrl(text: string | null | undefined): string | null {
  const m = text?.match(/https?:\/\/[^\s<>"'`]+/i);
  if (!m) return null;
  // Trailing punctuation is usually the sentence, not the link.
  const url = m[0].replace(/[).,;:!?\]]+$/, '');
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Which site a link is from, by host. */
export function siteOf(url: string | null | undefined): SiteKey | null {
  if (!url) return null;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\.|^m\./, '');
  } catch {
    return null;
  }
  if (host === 'instagram.com' || host.endsWith('.instagram.com') || host === 'instagr.am') return 'instagram';
  if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') return 'youtube';
  if (host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.watch') return 'facebook';
  if (host.includes('pinterest.') || host === 'pin.it') return 'pinterest';
  if (host === 'x.com' || host === 'twitter.com') return 'x';
  if (host === 'reddit.com' || host.endsWith('.reddit.com') || host === 'redd.it') return 'reddit';
  if (host === 'threads.net' || host === 'threads.com') return 'threads';
  return 'web';
}

/** A short, readable label for a link when there's no title yet: "instagram.com/reel/…". */
export function shortLink(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/$/, '');
    const host = u.hostname.replace(/^www\./, '');
    return path && path !== '/' ? `${host}${path.length > 24 ? `${path.slice(0, 24)}…` : path}` : host;
  } catch {
    return url.slice(0, 40);
  }
}

/**
 * When you want to try it, read from your own note: "try this on Monday evening" → that Monday at
 * 19:00; "this weekend" → the coming Saturday. Returns null when the note names no day.
 */
export function tryWhen(note: string | null | undefined, ctx: ParseContext): { date: string; time: string | null; text: string } | null {
  if (!note) return null;
  const s = note.toLowerCase().replace(/[’']/g, "'");
  const today = localDate(ctx.now, ctx.timeZone);
  let date: { date: string; text: string } | null = null;
  const weekend = s.match(/\b(this|next|on the|coming)?\s*weekend\b/);
  if (weekend) {
    const toSat = (6 - dayOfWeek(today) + 7) % 7;
    date = { date: addDays(today, weekend[1] === 'next' ? toSat + 7 : toSat), text: weekend[0].trim() };
  }
  date ??= findDate(s, ctx);
  if (!date) return null;
  const time = findTime(s);
  return { date: date.date, time: time && !time.ambiguous ? time.hhmm : null, text: [date.text, time?.text].filter(Boolean).join(' ') };
}

export interface IdeaLike {
  id: string;
  status: SavedStatus;
  tryOn: string | null;
  createdAt: string;
  taskId?: string | null;
}

/**
 * Ideas worth suggesting for a day: ones you saved for that day first, then ones with no day yet
 * (newest first), skipping anything already planned or tried, or meant for another day.
 */
export function ideasForDay<T extends IdeaLike>(items: T[], date: string, limit = 3): (T & { reason: 'for_day' | 'someday' })[] {
  const open = items.filter((i) => i.status === 'to_try' && !i.taskId);
  const forDay = open.filter((i) => i.tryOn === date).map((i) => ({ ...i, reason: 'for_day' as const }));
  const someday = open
    .filter((i) => !i.tryOn || i.tryOn < date) // undated, or a day that has passed without trying it
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((i) => ({ ...i, reason: 'someday' as const }));
  return [...forDay, ...someday].slice(0, limit);
}
