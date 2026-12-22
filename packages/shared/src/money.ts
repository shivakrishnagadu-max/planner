/** Money tracker helpers shared by the API and the web app. */

export type BillFrequencyId = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

/** Common currencies offered in the picker (any ISO 4217 code is accepted by the API). */
export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY', 'CNY', 'SAR', 'NZD', 'CHF', 'ZAR', 'MYR'] as const;

const TZ_CURRENCY: [RegExp, string][] = [
  [/^Asia\/(Kolkata|Calcutta)$/, 'INR'],
  [/^Asia\/Dubai$/, 'AED'],
  [/^Asia\/Riyadh$/, 'SAR'],
  [/^Asia\/Singapore$/, 'SGD'],
  [/^Asia\/Kuala_Lumpur$/, 'MYR'],
  [/^Asia\/Tokyo$/, 'JPY'],
  [/^Asia\/(Shanghai|Chongqing|Harbin)$/, 'CNY'],
  [/^Europe\/(London|Belfast)$/, 'GBP'],
  [/^Europe\/Zurich$/, 'CHF'],
  [/^Europe\//, 'EUR'],
  [/^Australia\//, 'AUD'],
  [/^Pacific\/Auckland$/, 'NZD'],
  [/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax)$/, 'CAD'],
  [/^Africa\/Johannesburg$/, 'ZAR'],
  [/^America\//, 'USD'],
];

/** A sensible first suggestion for the currency picker. The user always confirms it. */
export function guessCurrency(timeZone: string): string {
  return TZ_CURRENCY.find(([re]) => re.test(timeZone))?.[1] ?? 'USD';
}

export function formatMoney(amount: number, currency: string | null | undefined, opts: { compact?: boolean; locale?: string } = {}): string {
  const code = currency ?? 'USD';
  try {
    return new Intl.NumberFormat(opts.locale ?? (code === 'INR' ? 'en-IN' : undefined), {
      style: 'currency',
      currency: code,
      maximumFractionDigits: opts.compact ? 0 : 2,
      minimumFractionDigits: opts.compact ? 0 : undefined,
      notation: opts.compact && Math.abs(amount) >= 100_000 ? 'compact' : 'standard',
    }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
}

/** Round to cents without float noise. */
export const roundMoney = (n: number) => Math.round(n * 100) / 100;

const pad = (n: number) => String(n).padStart(2, '0');
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-based

/** First and last calendar dates of a YYYY-MM month. */
export function monthBounds(month: string): { first: string; last: string; days: number } {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const days = daysInMonth(y, m);
  return { first: `${month}-01`, last: `${month}-${pad(days)}`, days };
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

/**
 * Next due date after `date` for a bill. Month-based frequencies land on `anchorDay`, clamped to
 * the month's length — so a bill due on the 31st is due Feb 28, then Mar 31 (it never drifts).
 */
export function advanceDue(date: string, frequency: BillFrequencyId, anchorDay: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  if (frequency === 'weekly') {
    const t = new Date(Date.UTC(y, m - 1, d + 7));
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
  }
  const step = frequency === 'monthly' ? 1 : frequency === 'quarterly' ? 3 : 12;
  const next = shiftMonth(`${y}-${pad(m)}`, step);
  const [ny, nm] = next.split('-').map(Number) as [number, number];
  return `${next}-${pad(Math.min(anchorDay, daysInMonth(ny, nm)))}`;
}
