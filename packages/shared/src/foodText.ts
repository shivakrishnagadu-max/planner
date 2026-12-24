/**
 * "Describe it" without AI: split "2 rotis, a bowl of dal and curd" into items, read the amount
 * ("2", "half", "a", "1½", "small"), and match each against your foods and the starter list.
 * Only what doesn't match needs an AI estimate (or your own numbers).
 */

import { STARTER_FOODS } from './starterFoods';

export interface ParsedItem {
  /** The words as written, e.g. "2 rotis". */
  text: string;
  /** What's left once the amount is taken off, e.g. "rotis". */
  name: string;
  /** How many portions, e.g. 2, 0.5, or 1.5 for "a large bowl". */
  servings: number;
}

const NUM_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  half: 0.5, quarter: 0.25, couple: 2, few: 3, ek: 1, do: 2, teen: 3, char: 4, aadha: 0.5,
};
const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
const SIZES: Record<string, number> = { small: 0.75, little: 0.75, medium: 1, regular: 1, large: 1.5, big: 1.5, full: 1, heaped: 1.25 };
/** Container words that are part of the amount, not the food. */
const UNITS = new Set(['bowl', 'bowls', 'katori', 'katoris', 'cup', 'cups', 'glass', 'glasses', 'plate', 'plates', 'piece', 'pieces', 'pc', 'pcs', 'slice', 'slices', 'serving', 'servings', 'portion', 'portions', 'handful', 'handfuls', 'spoon', 'spoons', 'tbsp', 'tsp', 'mug', 'mugs', 'x', 'nos', 'no']);
const FILLER = new Set(['of', 'some', 'with', 'had', 'ate', 'i', 'for', 'my', 'the']);

export function splitFoods(text: string): string[] {
  return text
    .replace(/[ \t]+/g, ' ')
    .split(/,|;|\r?\n|\+|&|\band\b|\bwith\b|\baur\b|\bplus\b/i)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);
}

export function parseItem(raw: string): ParsedItem {
  const text = raw.trim();
  let rest = text.toLowerCase().replace(/[()]/g, ' ');
  let servings = 1;
  let explicit = false;
  // "1½", "1.5", "2x", "1/2"
  const m = rest.match(/^(\d+(?:[.,]\d+)?)?\s*([½¼¾⅓⅔])?(?:\s*\/\s*(\d+))?\s*x?\b/);
  if (m && (m[1] || m[2])) {
    let n = m[1] ? Number(m[1].replace(',', '.')) : 0;
    if (m[3] && m[1]) n = Number(m[1]) / Number(m[3]);
    if (m[2]) n += FRACTIONS[m[2]]!;
    if (n > 0) {
      servings = n;
      explicit = true;
    }
    rest = rest.slice(m[0].length);
  }
  const words = rest.split(/\s+/).filter(Boolean);
  const keep: string[] = [];
  let size = 1;
  for (const w of words) {
    if (!explicit && keep.length === 0 && w in NUM_WORDS) {
      servings = NUM_WORDS[w]!;
      explicit = true;
    } else if (keep.length === 0 && w in SIZES) size = SIZES[w]!;
    else if (UNITS.has(w) || FILLER.has(w)) continue;
    else keep.push(w);
  }
  const name = keep.join(' ').trim() || text.toLowerCase();
  return { text, name, servings: Math.min(20, Math.round(servings * size * 100) / 100) };
}

/** Lower-case, drop punctuation and plurals ("rotis" → "roti", "mangoes" → "mango", "oranges" → "orange"). */
export function normaliseFood(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 4 && w.endsWith('oes') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .join(' ');
}

/**
 * Servings of a food whose portion already counts pieces: "4 rotis" of a food portioned as
 * "2 rotis" is 2 servings, not 4. Other portions ("1 katori", "1 cup") count as written.
 */
export function servingsFor(item: ParsedItem, portion: string | null | undefined): number {
  if (!portion) return item.servings;
  const p = parseItem(portion);
  const words = new Set(normaliseFood(item.name).split(' '));
  const shared = normaliseFood(p.name).split(' ').some((w) => words.has(w));
  if (!shared || !(p.servings > 0)) return item.servings;
  return Math.max(0.25, Math.round((item.servings / p.servings) * 4) / 4);
}

export interface Matchable {
  name: string;
  aliases?: string[];
}

/** Best match for a food name: exact name/alias first, then all words contained. Null if nothing is close. */
export function matchFood<T extends Matchable>(name: string, foods: T[]): T | null {
  const q = normaliseFood(name);
  if (!q) return null;
  const keys = (f: T) => [f.name, ...(f.aliases ?? [])].map(normaliseFood);
  const exact = foods.find((f) => keys(f).includes(q));
  if (exact) return exact;
  const qWords = q.split(' ');
  // Every word of a food's name appears in what you wrote ("masala dosa" in "masala dosa with chutney"),
  // longest name first so "masala dosa" beats "dosa".
  const contained = foods
    .flatMap((f) => keys(f).map((k) => ({ f, k })))
    .filter(({ k }) => k.split(' ').every((w) => qWords.includes(w)))
    .sort((a, b) => b.k.length - a.k.length)[0];
  return contained?.f ?? null;
}

const DRINK = /\b(milk|lassi|tea|chai|coffee|chaas|buttermilk|juice|shake|smoothie|water)\b/i;

/**
 * About how much one portion weighs, e.g. "≈ 300 g" or "≈ 240 ml", from the starter list's sourced
 * gram weights (matched by source, so foods copied into "my foods" keep it). Portions that already
 * say their weight, like "1 katori (150 g)", and foods without a known weight give null.
 */
export function portionWeight(f: { name?: string | null; portion?: string | null; source?: string | null }): string | null {
  if (!f.portion || /\d\s*(g|gm|grams?|ml)\b/i.test(f.portion)) return null;
  const s = f.source ? STARTER_FOODS.find((x) => x.source === f.source) : undefined;
  if (!s || s.portion !== f.portion) return null;
  const liquid = /glass|tea cup/i.test(s.portion) || DRINK.test(s.name);
  return `≈ ${s.grams} ${liquid ? 'ml' : 'g'}`;
}
