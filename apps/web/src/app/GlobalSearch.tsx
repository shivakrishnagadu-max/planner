import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { BookHeart, Bell, CalendarDays, CheckSquare, Images, Mountain, Repeat, Search, Wallet } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useUi } from '@/lib/store';
import { Modal, Spinner } from '@/components/ui';

interface Hit {
  type: string;
  id: string;
  title: string;
  subtitle: string;
  href: string;
}
const ICONS: Record<string, React.ElementType> = { event: CalendarDays, task: CheckSquare, reminder: Bell, diary: BookHeart, photo: Images, goal: Mountain, habit: Repeat, expense: Wallet };

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function GlobalSearch() {
  const { searchOpen, setSearchOpen } = useUi();
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim());
  const navigate = useNavigate();
  const results = useQuery({
    queryKey: ['search', dq],
    queryFn: () => api.get<Hit[]>(`/search${qs({ q: dq })}`),
    enabled: searchOpen && dq.length >= 2,
  });
  const close = () => {
    setSearchOpen(false);
    setQ('');
  };
  return (
    <Modal open={searchOpen} onClose={close} title="Search everything">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Try “birthday”, “dentist” or “beach”"
          aria-label="Search"
          className="h-12 w-full rounded-xl border border-border bg-surface-2 pl-10 pr-3 text-sm outline-none focus:border-primary"
        />
      </div>
      <div className="mt-3 min-h-24">
        {results.isFetching && <Spinner className="mx-auto mt-6" />}
        {!results.isFetching && dq.length >= 2 && results.data?.length === 0 && <p className="mt-6 text-center text-sm text-muted">No matches for “{dq}”.</p>}
        <ul className="flex flex-col gap-1">
          {results.data?.map((h) => {
            const Icon = ICONS[h.type] ?? Search;
            return (
              <li key={`${h.type}-${h.id}`}>
                <button
                  onClick={() => {
                    navigate(h.href);
                    close();
                  }}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-surface-2"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{h.title}</span>
                    <span className="block truncate text-xs capitalize text-muted">
                      {h.type} · {h.subtitle}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );
}
