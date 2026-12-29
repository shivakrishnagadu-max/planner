import { NavLink, Outlet, useLocation } from 'react-router';
import { BookHeart } from 'lucide-react';
import { useToday } from '@/lib/dates';
import { PageHeader } from '@/components/ui';
import { cn } from '@/lib/cn';

/** Journal = your days (diary), your photos, and the year in review — one section. */
export default function JournalLayout() {
  const year = useToday().slice(0, 4);
  const { pathname } = useLocation();
  const tabs = [
    { to: '/journal', label: 'Day', end: true },
    { to: '/journal/photos', label: 'Photos', end: false },
    { to: `/journal/year/${year}`, label: 'Year in review', end: false, match: '/journal/year' },
  ];
  return (
    <div>
      <PageHeader title="Journal" subtitle="Your days, your photos and your year — built from what you record." icon={<BookHeart className="h-6 w-6" />} />
      <nav aria-label="Journal sections" className="no-print scroll-thin -mt-2 mb-5 overflow-x-auto">
        <div className="inline-flex rounded-xl border border-border bg-surface-2 p-1">
          {tabs.map((t) => (
            <NavLink
              key={t.label}
              to={t.to}
              end={t.end}
              className={({ isActive }) =>
                cn(
                  'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold transition',
                  isActive || (t.match && pathname.startsWith(t.match)) ? 'bg-primary text-on-primary underline decoration-2 underline-offset-4 shadow' : 'text-muted hover:text-text',
                )
              }
            >
              {t.label}
            </NavLink>
          ))}
        </div>
      </nav>
      <Outlet />
    </div>
  );
}
