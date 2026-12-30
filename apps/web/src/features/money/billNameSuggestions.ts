/** Common bill/subscription names offered as suggestions while typing (doc item 6). */
export const COMMON_BILL_NAMES = [
  'Rent',
  'Netflix',
  'Electricity',
  'Water bill',
  'Internet / Wi-Fi',
  'Mobile recharge',
  'EMI',
  'Insurance',
  'Gym',
  'Spotify',
  'Amazon Prime',
  'Disney+ Hotstar',
  'YouTube Premium',
  'Gas cylinder',
  'Maid',
  'School fees',
  'Credit card bill',
  'Loan EMI',
  'Maintenance',
  'DTH / Cable',
] as const;

/** Frequent misspellings / shorthand → the name we save. Keys are lowercase. */
const CORRECTIONS: Record<string, string> = {
  netflx: 'Netflix',
  netfix: 'Netflix',
  netflixs: 'Netflix',
  electrcity: 'Electricity',
  electricty: 'Electricity',
  electricitybill: 'Electricity',
  'electricity bill': 'Electricity',
  rentt: 'Rent',
  'house rent': 'Rent',
  wifi: 'Internet / Wi-Fi',
  'wi-fi': 'Internet / Wi-Fi',
  internet: 'Internet / Wi-Fi',
  broadband: 'Internet / Wi-Fi',
  spotfy: 'Spotify',
  hotstar: 'Disney+ Hotstar',
  prime: 'Amazon Prime',
  'amazon prime video': 'Amazon Prime',
  youtube: 'YouTube Premium',
  emi: 'EMI',
  gymm: 'Gym',
  insurence: 'Insurance',
  maintanance: 'Maintenance',
  maintenancebill: 'Maintenance',
  'credit card': 'Credit card bill',
  'mobile bill': 'Mobile recharge',
  recharge: 'Mobile recharge',
};

/** Auto-correct a typed bill name: known misspellings, canonical casing, tidy spacing. */
export function correctBillName(input: string): string {
  const tidy = input.trim().replace(/\s+/g, ' ');
  if (!tidy) return '';
  const lower = tidy.toLowerCase();
  if (CORRECTIONS[lower]) return CORRECTIONS[lower];
  const common = COMMON_BILL_NAMES.find((n) => n.toLowerCase() === lower);
  if (common) return common;
  // Capitalise each word, but leave words that already have inner capitals (e.g. iCloud) alone.
  return tidy
    .split(' ')
    .map((w) => (/[A-Z]/.test(w.slice(1)) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}

/**
 * Suggestions for the bill-name field: the user's own past bill names first,
 * then common names, filtered by what's typed (prefix matches before contains).
 */
export function suggestBillNames(query: string, existing: string[] = [], limit = 6): string[] {
  const q = query.trim().toLowerCase();
  const seen = new Set<string>();
  const pool: string[] = [];
  for (const name of [...existing, ...COMMON_BILL_NAMES]) {
    const key = name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    pool.push(name.trim());
  }
  if (!q) return pool.slice(0, limit);
  const starts = pool.filter((n) => n.toLowerCase().startsWith(q) && n.toLowerCase() !== q);
  const contains = pool.filter((n) => !n.toLowerCase().startsWith(q) && n.toLowerCase().includes(q));
  // A near-miss spelling (e.g. "netflx") should still surface its correction.
  const corrected = correctBillName(query);
  const extra = corrected && corrected.toLowerCase() !== q && !starts.includes(corrected) && !contains.includes(corrected) ? [corrected] : [];
  return [...extra, ...starts, ...contains].slice(0, limit);
}
