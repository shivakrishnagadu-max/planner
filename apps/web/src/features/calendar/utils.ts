import { useEffect, useState } from 'react';
import { addDays, localDate, localTime, type EventOccurrence } from '@lp/shared';

export const CATEGORIES = ['work', 'personal', 'family', 'health', 'social', 'travel', 'other'] as const;
export const KINDS = ['event', 'meeting', 'appointment', 'birthday', 'anniversary'] as const;

const CAT_COLORS: Record<string, string> = {
  work: 'var(--c1)',
  personal: 'var(--c2)',
  family: 'var(--c3)',
  health: 'var(--c4)',
  social: 'var(--c5)',
  travel: 'var(--c6)',
  other: 'var(--text-muted)',
};
export const categoryColor = (c: string) => CAT_COLORS[c] ?? 'var(--primary)';

export const KIND_EMOJI: Record<string, string> = { birthday: '🎂', anniversary: '💝', meeting: '👥', appointment: '📍', event: '' };

export const RECURRENCE_PRESETS = [
  { value: '', label: 'Does not repeat' },
  { value: 'FREQ=DAILY', label: 'Every day' },
  { value: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', label: 'Every weekday' },
  { value: 'FREQ=WEEKLY', label: 'Every week' },
  { value: 'FREQ=MONTHLY', label: 'Every month' },
  { value: 'FREQ=YEARLY', label: 'Every year' },
  { value: 'custom', label: 'Custom rule…' },
] as const;

export function presetFor(rrule: string | null | undefined): string {
  if (!rrule) return '';
  return RECURRENCE_PRESETS.some((p) => p.value === rrule) ? rrule : 'custom';
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function addMonths(date: string, n: number): string {
  const [y, m] = date.split('-').map(Number);
  const total = y! * 12 + (m! - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}-01`;
}

/** A local date + minutes from midnight → `YYYY-MM-DDTHH:mm` (rolls into the next day at 24:00). */
export function slotToLocal(date: string, minutes: number): string {
  const day = addDays(date, Math.floor(minutes / 1440));
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${day}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Local dates covered by an occurrence (capped). */
export function occurrenceDates(o: EventOccurrence, tz: string): string[] {
  const start = localDate(new Date(o.occurrenceStart), tz);
  const endInstant = new Date(Math.max(new Date(o.occurrenceStart).getTime(), new Date(o.occurrenceEnd).getTime() - 1));
  const end = localDate(endInstant, tz);
  const out: string[] = [];
  for (let d = start; d <= end && out.length < 42; d = addDays(d, 1)) out.push(d);
  return out;
}

export function groupByDate(items: EventOccurrence[], tz: string): Map<string, EventOccurrence[]> {
  const map = new Map<string, EventOccurrence[]>();
  for (const o of items) for (const d of occurrenceDates(o, tz)) map.set(d, [...(map.get(d) ?? []), o]);
  return map;
}

export interface Positioned<T> {
  item: T;
  top: number; // minutes from day start
  height: number; // minutes
  lane: number;
  lanes: number;
}

/** Lay out timed blocks for one day into side-by-side lanes. */
export function layoutDay<T>(blocks: { item: T; startMin: number; endMin: number }[]): Positioned<T>[] {
  const sorted = [...blocks].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
  const laneEnds: number[] = [];
  const placed = sorted.map((b) => {
    let lane = laneEnds.findIndex((end) => end <= b.startMin);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(b.endMin);
    } else laneEnds[lane] = b.endMin;
    return { ...b, lane };
  });
  // lanes per overlapping cluster
  return placed.map((p) => {
    const overlapping = placed.filter((q) => q.startMin < p.endMin && p.startMin < q.endMin);
    const lanes = Math.max(...overlapping.map((q) => q.lane)) + 1;
    return { item: p.item, top: p.startMin, height: Math.max(20, p.endMin - p.startMin), lane: p.lane, lanes };
  });
}

/** Minutes [start, end) of an occurrence clipped to a local date. */
export function clipToDay(o: { occurrenceStart: string; occurrenceEnd: string }, date: string, tz: string) {
  const s = new Date(o.occurrenceStart);
  const e = new Date(o.occurrenceEnd);
  const startMin = localDate(s, tz) < date ? 0 : minutesOf(localTime(s, tz));
  const endMin = localDate(e, tz) > date ? 24 * 60 : minutesOf(localTime(e, tz));
  return { startMin, endMin: Math.max(endMin, startMin + 15) };
}
