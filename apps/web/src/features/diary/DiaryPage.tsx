import { useSearchParams } from 'react-router';
import { BookHeart, CalendarDays, ChevronLeft, ChevronRight, History, Search } from 'lucide-react';
import { addDays, fmtDate, useToday } from '@/lib/dates';
import { Button, Input, PageHeader, Tabs } from '@/components/ui';
import { DayView } from './DayView';
import { PeriodView } from './PeriodView';
import { OnThisDayView, SearchView } from './SearchViews';

type Tab = 'day' | 'week' | 'month' | 'year' | 'search' | 'otd';
const TABS: Tab[] = ['day', 'week', 'month', 'year', 'search', 'otd'];

function shift(date: string, tab: Tab, dir: 1 | -1): string {
  if (tab === 'week') return addDays(date, 7 * dir);
  if (tab === 'month') {
    const [y, m] = date.split('-').map(Number);
    const d = new Date(Date.UTC(y!, m! - 1 + dir, 1));
    return d.toISOString().slice(0, 10);
  }
  if (tab === 'year') return `${Number(date.slice(0, 4)) + dir}-01-01`;
  return addDays(date, dir);
}

function navLabel(date: string, tab: Tab) {
  if (tab === 'month') return fmtDate(date, { month: 'long', year: 'numeric' });
  if (tab === 'year') return date.slice(0, 4);
  if (tab === 'week') return `Week of ${fmtDate(date, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  return fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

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

  const datedTab = tab !== 'search';

  return (
    <div>
      <PageHeader
        title="Daily Diary"
        subtitle="Your life, written automatically from the moments you record."
        icon={<BookHeart className="h-6 w-6" />}
      />

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="scroll-thin -mx-1 overflow-x-auto px-1">
          <Tabs<Tab>
            value={tab}
            onChange={(t) => update({ tab: t === 'day' ? null : t, new: null })}
            options={[
              { value: 'day', label: 'Day' },
              { value: 'week', label: 'Week' },
              { value: 'month', label: 'Month' },
              { value: 'year', label: 'Year' },
              { value: 'search', label: <span className="inline-flex items-center gap-1"><Search className="h-3.5 w-3.5" /> Search</span> },
              { value: 'otd', label: <span className="inline-flex items-center gap-1"><History className="h-3.5 w-3.5" /> On This Day</span> },
            ]}
          />
        </div>
        {datedTab && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="icon" onClick={() => update({ date: shift(date, tab, -1) })} aria-label="Previous">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <p className="min-w-0 px-1 text-center font-display text-sm font-bold sm:min-w-56" aria-live="polite">
              {navLabel(date, tab)}
            </p>
            <Button variant="outline" size="icon" onClick={() => update({ date: shift(date, tab, 1) })} aria-label="Next">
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
      {(tab === 'week' || tab === 'month' || tab === 'year') && <PeriodView period={tab} date={date} today={today} onOpenDay={openDay} />}
      {tab === 'search' && <SearchView onOpenDay={openDay} />}
      {tab === 'otd' && <OnThisDayView date={date} onOpenDay={openDay} />}
    </div>
  );
}
