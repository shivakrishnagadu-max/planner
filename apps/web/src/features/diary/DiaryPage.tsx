import { useSearchParams } from 'react-router';
import { CalendarDays, ChevronLeft, ChevronRight, History, Search } from 'lucide-react';
import { addDays, fmtDate, useToday } from '@/lib/dates';
import { Button, Input, Tabs } from '@/components/ui';
import { DayView } from './DayView';
import { OnThisDayView, SearchView } from './SearchViews';

type Tab = 'day' | 'search' | 'otd';
const TABS: Tab[] = ['day', 'search', 'otd'];

/** The Day tab of Journal: one day at a time, plus search and On This Day. */
export default function DiaryPage() {
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const rawDate = params.get('date');
  const date = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : today;
  const rawTab = params.get('tab') as Tab | null;
  const tab: Tab = rawTab && TABS.includes(rawTab) ? rawTab : 'day';
  const focusComposer = params.get('new') === '1';

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: patch.tab === undefined });
  };
  const openDay = (d: string) => update({ date: d, tab: null, new: null });

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="scroll-thin -mx-1 overflow-x-auto px-1">
          <Tabs<Tab>
            value={tab}
            onChange={(t) => update({ tab: t === 'day' ? null : t, new: null })}
            options={[
              { value: 'day', label: 'Day' },
              { value: 'search', label: <span className="inline-flex items-center gap-1"><Search className="h-3.5 w-3.5" /> Search</span> },
              { value: 'otd', label: <span className="inline-flex items-center gap-1"><History className="h-3.5 w-3.5" /> On This Day</span> },
            ]}
          />
        </div>
        {tab !== 'search' && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="icon" onClick={() => update({ date: addDays(date, -1) })} aria-label="Previous day">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <p className="min-w-0 px-1 text-center font-display text-sm font-bold sm:min-w-56" aria-live="polite">
              {fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
            <Button variant="outline" size="icon" onClick={() => update({ date: addDays(date, 1) })} aria-label="Next day">
              <ChevronRight className="h-4 w-4" />
            </Button>
            <label className="relative">
              <span className="sr-only">Pick a date</span>
              <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <Input type="date" value={date} onChange={(e) => e.target.value && update({ date: e.target.value })} className="w-44 pl-9" />
            </label>
            {date !== today && (
              <Button variant="soft" size="md" onClick={() => update({ date: null })}>
                Today
              </Button>
            )}
          </div>
        )}
      </div>

      {tab === 'day' && <DayView date={date} focusComposer={focusComposer} />}
      {tab === 'search' && <SearchView onOpenDay={openDay} />}
      {tab === 'otd' && <OnThisDayView date={date} onOpenDay={openDay} />}
    </div>
  );
}
