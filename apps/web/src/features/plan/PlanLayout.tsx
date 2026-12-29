import { NavLink, Outlet } from 'react-router';
import { CalendarDays } from 'lucide-react';
import { PageHeader } from '@/components/ui';
import { cn } from '@/lib/cn';

const TABS = [
  { to: '/plan', label: 'Calendar', end: true },
  { to: '/plan/tasks', label: 'Tasks & reminders', end: false },
  { to: '/plan/goals', label: 'Goals', end: false },
  { to: '/plan/saved', label: 'Saved to try', end: false },
];

/** Plan = calendar + tasks (with their reminders) + goals + things saved to try, one section. */
export default function PlanLayout() {
  return (
    <div>
      <PageHeader title="Plan" icon={<CalendarDays className="h-6 w-6" />} subtitle="What's coming up, what to do, and where you're heading" />
      <nav aria-label="Plan sections" className="scroll-thin mb-5 flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border bg-surface-2 p-1 sm:inline-flex">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) => cn('shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold transition', isActive ? 'bg-primary text-on-primary underline decoration-2 underline-offset-4 shadow' : 'text-muted hover:text-text')}
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
