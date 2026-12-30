import { Link, Outlet, useLocation } from 'react-router';
import { BookHeart, Search } from 'lucide-react';
import { useToday } from '@/lib/dates';
import { PageHeader } from '@/components/ui';
import { cn } from '@/lib/cn';

/** Journal = your days (diary), photos, On This Day and the year in review — one section, one tab row. */
export default function JournalLayout() {
  const year = useToday().slice(0, 4);
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  const diaryTab = params.get('tab');
  const date = params.get('date');
  const dayQuery = date ? `?date=${date}` : '';
  const tabs = [
    { to: `/journal${dayQuery}`, label: 'Day', active: pathname === '/journal' && diaryTab !== 'otd' && diaryTab !== 'search' },
    { to: '/journal/photos', label: 'Photos', active: pathname.startsWith('/journal/photos') },
    { to: `/journal?tab=otd${date ? `&date=${date}` : ''}`, label: 'On This Day', active: pathname === '/journal' && diaryTab === 'otd' },
    { to: `/journal/year/${year}`, label: 'Year in review', active: pathname.startsWith('/journal/year') },
  ];
  const searchActive = pathname === '/journal' && diaryTab === 'search';
  return (
    <div>
      <PageHeader title="Journal" subtitle="Your days, your photos and your year — built from what you record." icon={<BookHeart className="h-6 w-6" />} />
      <nav aria-label="Journal sections" className="no-print -mt-2 mb-5 flex items-center gap-2">
        <div className="scroll-thin overflow-x-auto">
          <div className="inline-flex rounded-xl border border-border bg-surface-2 p-1">
            {tabs.map((t) => (
              <Link
                key={t.label}
                to={t.to}
                aria-current={t.active ? 'page' : undefined}
                className={cn(
                  'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition active:scale-[0.98]',
                  t.active ? 'bg-primary text-on-primary' : 'text-muted hover:text-text',
                )}
              >
                {t.label}
              </Link>
            ))}
          </div>
        </div>
        <Link
          to="/journal?tab=search"
          aria-label="Search your diary"
          aria-current={searchActive ? 'page' : undefined}
          className={cn(
            'ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-border transition active:scale-[0.98]',
            searchActive ? 'bg-primary text-on-primary' : 'bg-surface-2 text-muted hover:text-text',
          )}
        >
          <Search className="h-4 w-4" strokeWidth={1.75} />
        </Link>
      </nav>
      <Outlet />
    </div>
  );
}
