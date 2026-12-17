import { monthMatrix } from '@/lib/dates';

export { addDays, weekStart } from '@lp/shared';
export type { CalendarEvent, EventOccurrence } from '@lp/shared';

/** First and last date of the 6-week month grid containing `focus`. */
export function monthMatrixRange(focus: string): { from: string; to: string } {
  const [y, m] = focus.split('-').map(Number);
  const days = monthMatrix(y!, m!);
  return { from: days[0]!, to: days[days.length - 1]! };
}
