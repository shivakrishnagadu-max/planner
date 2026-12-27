/** Small per-device choices ("Keep as is" for today, tip already read) and Vune's celebrations. */
import { useSyncExternalStore } from 'react';
import { habitRhythm, localDate, type Habit } from '@lp/shared';

interface Choices {
  /** habit id → the date they chose "Keep as is". */
  kept: Record<string, string>;
  tipSeen: boolean;
}

const KEY = 'dayvune-atomic';
const read = (): Choices => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Choices>;
    return { kept: v.kept ?? {}, tipSeen: v.tipSeen === true };
  } catch {
    return { kept: {}, tipSeen: false };
  }
};

function signal<T>(initial: T) {
  let value = initial;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
      subs.forEach((s) => s());
    },
    subscribe: (cb: () => void) => {
      subs.add(cb);
      return () => void subs.delete(cb);
    },
  };
}

const choices = signal(read());
export const useChoices = () => useSyncExternalStore(choices.subscribe, choices.get);
function save(next: Choices) {
  choices.set(next);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: remembered until the page closes */
  }
}
export const markTipSeen = () => save({ ...choices.get(), tipSeen: true });
export const keepAsIs = (habitId: string, date: string) =>
  // Older days no longer matter, so the list never grows.
  save({
    ...choices.get(),
    kept: {
      ...Object.fromEntries(Object.entries(choices.get().kept).filter(([, d]) => d === date)),
      [habitId]: date,
    },
  });

/** How the days before `date` went for this habit (needs RHYTHM_DAYS of history in doneDates). */
export const rhythmOf = (h: Habit, date: string, tz: string) => habitRhythm(h, h.doneDates, date, localDate(new Date(h.createdAt), tz));

export interface Party {
  kind: 'started' | 'bounced';
  line: string;
  id: number;
}
const party = signal<Party | null>(null);
export const useParty = () => useSyncExternalStore(party.subscribe, party.get);
let last = 0;
/** 1.2s sparkle pop, or 1.5s sunglasses slide-in. Never blocks taps. */
export function celebrate(kind: Party['kind'], line: string) {
  const id = ++last;
  party.set({ kind, line, id });
  setTimeout(() => party.get()?.id === id && party.set(null), kind === 'started' ? 1200 : 1500);
}
