import { NavLink, Navigate, Outlet } from 'react-router';
import { ShieldCheck } from 'lucide-react';
import { useMe } from '@/hooks/useMe';
import { PageHeader, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';

const TABS = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/users', label: 'Users', end: false },
  { to: '/admin/attention', label: 'Needs attention', end: false },
  { to: '/admin/limits', label: 'Limits', end: false },
];

/** Only decides what to show; the API checks admin access on every request. */
export default function AdminLayout() {
  const me = useMe();
  if (!me.data) return <Skeleton className="h-64" />;
  if (!me.data.capabilities.admin) return <Navigate to="/today" replace />;
  return (
    <div>
      <PageHeader title="Admin" icon={<ShieldCheck className="h-6 w-6" />} subtitle="Accounts, plans and payments. Planner content is never shown here." />
      <nav aria-label="Admin sections" className="scroll-thin mb-5 flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border bg-surface-2 p-1 sm:inline-flex">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) => cn('shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold transition', isActive ? 'bg-primary text-on-primary' : 'text-muted hover:text-text')}
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
