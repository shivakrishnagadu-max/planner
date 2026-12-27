import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { ADMIN_PLAN_FILTERS, ADMIN_WHATSAPP_FILTERS, type AdminPlanFilter, type AdminUserPage, type AdminUserSearch, type AdminWhatsAppFilter } from '@lp/shared';
import { api } from '@/lib/api';
import { qk } from '@/hooks/useMe';
import { useTimeZone } from '@/lib/dates';
import { Button, Card, EmptyState, ErrorNote, Field, Input, Select, Skeleton } from '@/components/ui';
import { fmtDay, PlanBadge, WHATSAPP_LABEL } from './parts';

const PLAN_LABEL: Record<AdminPlanFilter, string> = { all: 'All plans', paying: 'All paying', free: 'Free', founding: 'Founding', base: 'Base', ai_premium: 'AI Premium', expired: 'Plan ended' };

export default function UsersPage() {
  const tz = useTimeZone();
  // Filters live in the address so overview tiles can link here; the search text (a name or email) does not.
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [text]);

  const oneOf = <T extends string>(all: readonly T[], v: string | null) => all.find((x) => x === v) ?? all[0]!;
  const plan = oneOf(ADMIN_PLAN_FILTERS, params.get('plan'));
  const whatsapp: AdminWhatsAppFilter = oneOf(ADMIN_WHATSAPP_FILTERS, params.get('whatsapp'));
  const expiring = [7, 30].find((n) => String(n) === params.get('expiring'));
  const set = (key: string, value: string) => {
    const p = new URLSearchParams(params);
    if (value) p.set(key, value);
    else p.delete(key);
    setPage(1);
    setParams(p, { replace: true });
  };
  const search: AdminUserSearch = { q, plan, whatsapp, page, ...(expiring ? { expiringDays: expiring, sort: 'expiry' as const } : {}) };
  const list = useQuery({ queryKey: qk.admin('users', search), queryFn: () => api.post<AdminUserPage>('/manage/users/search', search), placeholderData: keepPreviousData });
  const d = list.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;

  return (
    <div className="space-y-4">
      <Card>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Search">{(id) => <Input id={id} type="search" value={text} placeholder="Name, email or payment ID" onChange={(e) => setText(e.target.value)} />}</Field>
          <Field label="Plan">
            {(id) => (
              <Select id={id} value={plan} onChange={(e) => set('plan', e.target.value === 'all' ? '' : e.target.value)}>
                {ADMIN_PLAN_FILTERS.map((p) => <option key={p} value={p}>{PLAN_LABEL[p]}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Plan ends">
            {(id) => (
              <Select id={id} value={expiring ?? ''} onChange={(e) => set('expiring', e.target.value)}>
                <option value="">Any time</option>
                <option value="7">Within 7 days</option>
                <option value="30">Within 30 days</option>
              </Select>
            )}
          </Field>
          <Field label="WhatsApp">
            {(id) => (
              <Select id={id} value={whatsapp} onChange={(e) => set('whatsapp', e.target.value === 'all' ? '' : e.target.value)}>
                <option value="all">Any</option>
                <option value="on">On</option>
                <option value="off">Off</option>
              </Select>
            )}
          </Field>
        </div>
      </Card>
      <Card>
        {list.isError ? (
          <ErrorNote error={list.error} />
        ) : !d ? (
          <Skeleton className="h-48" />
        ) : !d.users.length ? (
          <EmptyState icon={<Users className="h-6 w-6" />} title="No users match" text="Try a different search or filter." />
        ) : (
          <>
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="pb-2 pr-4 font-semibold">User</th>
                    <th className="pb-2 pr-4 font-semibold">Plan</th>
                    <th className="pb-2 pr-4 font-semibold">Plan ends</th>
                    <th className="pb-2 pr-4 font-semibold">WhatsApp</th>
                    <th className="pb-2 font-semibold">Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {d.users.map((u) => (
                    <tr key={u.id} className="border-t border-border">
                      <td className="max-w-64 py-2.5 pr-4">
                        <Link to={`/admin/users/${u.id}`} className="block truncate font-semibold text-primary hover:underline">{u.displayName}</Link>
                        <p className="truncate text-xs text-muted">{u.email ?? 'No email'}</p>
                      </td>
                      <td className="py-2.5 pr-4"><PlanBadge user={u} /></td>
                      <td className="whitespace-nowrap py-2.5 pr-4">{u.periodEnd && u.plan !== 'free' ? fmtDay(u.periodEnd, tz) : '—'}</td>
                      <td className="whitespace-nowrap py-2.5 pr-4">{WHATSAPP_LABEL[u.whatsapp]}</td>
                      <td className="whitespace-nowrap py-2.5">{fmtDay(u.createdAt, tz)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-xs text-muted" role="status">{d.total} {d.total === 1 ? 'user' : 'users'}{pages > 1 && ` · page ${page} of ${pages}`}</p>
              {pages > 1 && (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                  <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
                </div>
              )}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
