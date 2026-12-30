import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { Droplets, LogOut, Menu, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SavedItem } from '@lp/shared';
import { useAuth } from '@/lib/auth';
import { useMe, useInvalidate } from '@/hooks/useMe';
import { useUi } from '@/lib/store';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button, Spinner } from '@/components/ui';
import { ADMIN_NAV, NAV, SETTINGS_NAV, SUPPORT_NAV, type NavItem } from './nav';
import { GlobalSearch } from './GlobalSearch';
import { NotificationsBell } from './Notifications';
import { VuneParty } from '@/features/atomic/Vune';
import { AssistantPanel } from '@/features/assistant/AssistantPanel';
import { VuneCelebration } from '@/components/VuneCelebration';
import { ErrorBoundary } from './ErrorBoundary';
import { FocusPill, FocusProvider } from '@/features/focus/FocusProvider';
import { LEGAL_VERSION, isAcceptedLegalVersion } from '@lp/shared';
import { LegalAcceptanceGate, recordPendingConsents } from '@/features/auth/LegalAgreement';

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/mascot.svg" alt="Vune" className="h-10 w-10 object-contain" />
      <div className="leading-tight">
        <p className="font-display text-[15px] font-extrabold">Dayvune</p>
        <p className="text-[11px] text-muted">planned day by day</p>
      </div>
    </div>
  );
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const admin = useMe().data?.capabilities.admin;
  return (
    <>
      <NavLinks label="Main" items={[...NAV, SETTINGS_NAV]} onNavigate={onNavigate} />
      <div className="my-2 border-t border-border" />
      <NavLinks label="Help" items={admin ? [SUPPORT_NAV, ADMIN_NAV] : [SUPPORT_NAV]} onNavigate={onNavigate} />
    </>
  );
}

function NavLinks({ label: navLabel, items, onNavigate }: { label: string; items: NavItem[]; onNavigate?: () => void }) {
  // Untried count for the Saved to try pill; shares the ['saved'] cache with the page.
  const saved = useQuery({ queryKey: ['saved'], queryFn: () => api.get<SavedItem[]>('/saved'), enabled: items.some((i) => i.to === '/saved') });
  const untried = (saved.data ?? []).filter((i) => i.status === 'to_try').length;
  return (
    <nav aria-label={navLabel} className="flex flex-col gap-1">
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/today'}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition',
              isActive ? 'text-on-primary' : 'text-muted hover:bg-surface-2 hover:text-text',
            )
          }
        >
          {({ isActive }) => (
            <>
              {isActive && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-xl bg-primary shadow-md" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />}
              <Icon className="relative h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden />
              <span className="relative">{label}</span>
              {to === '/saved' && untried > 0 && (
                <span
                  aria-label={`${untried} to try`}
                  className="relative ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums"
                  style={{ background: 'var(--nav-badge-bg)', color: 'var(--nav-badge-text)' }}
                >
                  {untried}
                </span>
              )}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

const QUICK = [
  { label: 'Task', to: '/plan/tasks?new=1' },
  { label: 'Event', to: '/plan?new=1' },
  { label: 'Expense', to: '/money?add=1' },
  { label: 'Journal note', to: '/journal?new=1' },
  { label: 'Photo', to: '/journal/photos?upload=1' },
];

function QuickAdd() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const trackWater = useMe().data?.preferences.trackWater ?? false;
  const addWater = async () => {
    setOpen(false);
    try {
      await api.post('/health/water', { amountMl: 250 });
      invalidate(['water']);
      toast.success('Logged 250 ml of water 💧');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <div className="relative shrink-0">
      <Button size="md" variant="gradient" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu">
        <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Quick add</span>
      </Button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6 }}
            className="card absolute right-0 z-40 mt-2 w-48 max-w-[calc(100vw-2rem)] p-1.5"
            onMouseLeave={() => setOpen(false)}
          >
            {trackWater && (
              <button role="menuitem" onClick={addWater} className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium hover:bg-surface-2">
                <Droplets className="h-4 w-4 text-c1" /> +250 ml water
              </button>
            )}
            {QUICK.map((q) => (
              <button
                key={q.to}
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  navigate(q.to);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium hover:bg-surface-2"
              >
                <Plus className="h-4 w-4 text-primary" /> New {q.label.toLowerCase()}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function AppShell() {
  const { signOut, name, signedIn } = useAuth();
  const me = useMe();
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  const { setAssistantOpen, setSearchOpen } = useUi();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setSearchOpen]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  // New accounts start in UTC: adopt this device's zone once (the user can change it in Settings).
  const qc = useQueryClient();
  useEffect(() => {
    const p = me.data?.profile;
    // The API refuses changes until the Terms are accepted, and this is only tried once.
    if (!p || !isAcceptedLegalVersion(p.legalTermsVersion)) return;
    const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
    let asked = false;
    try {
      asked = localStorage.getItem(`lp-tz-init-${p.id}`) === '1';
    } catch {
      /* ignore */
    }
    if (p.timezone === 'UTC' && device && device !== 'UTC' && !asked) {
      try {
        localStorage.setItem(`lp-tz-init-${p.id}`, '1');
      } catch {
        /* ignore */
      }
      api.put('/me/profile', { timezone: device }).then(() => qc.invalidateQueries());
    }
  }, [me.data, qc]);

  // Sign-up optional consents chosen before redirect: record once signed in + legal accepted.
  useEffect(() => {
    if (me.data && isAcceptedLegalVersion(me.data.profile.legalTermsVersion)) {
      // Silently upgrade a prior accepted version (consent choices unchanged).
      if (me.data.profile.legalTermsVersion !== LEGAL_VERSION) {
        api.post('/me/legal-acceptance', { version: LEGAL_VERSION }).catch(() => undefined);
      }
      recordPendingConsents()
        .then(() => qc.invalidateQueries({ queryKey: ['me'] }))
        .catch(() => undefined);
    }
  }, [me.data, qc]);

  // Don't flash the homepage while /me loads: a new account then gets the
  // Terms gate seconds later, which reads as a laggy popup.
  if (signedIn && me.isPending) {
    return (
      <div className="grid min-h-dvh place-items-center p-4" role="status" aria-label="Loading your account">
        <div className="text-center">
          <Spinner className="mx-auto h-8 w-8" />
          <p className="mt-3 text-sm font-semibold text-muted">Setting up your account…</p>
        </div>
      </div>
    );
  }

  if (me.data && !isAcceptedLegalVersion(me.data.profile.legalTermsVersion)) {
    return <LegalAcceptanceGate />;
  }

  return (
    <FocusProvider>
    <div className="min-h-dvh lg:pl-64">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100] focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-on-primary">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-border bg-surface/80 p-4 backdrop-blur-xl lg:flex">
        <Logo />
        <div className="scroll-thin mt-6 flex-1 overflow-y-auto">
          <SidebarNav />
        </div>
        <div className="mt-4 flex items-center justify-between rounded-xl bg-surface-2 p-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{me.data?.profile.displayName ?? name ?? 'Friend'}</p>
            <p className="truncate text-xs text-muted">{me.data?.profile.timezone}</p>
          </div>
          <Button variant="ghost" size="iconSm" onClick={() => signOut()} aria-label="Sign out">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {drawer && (
          <motion.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
            <motion.aside initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ type: 'spring', damping: 30, stiffness: 300 }} className="absolute inset-y-0 left-0 flex w-72 flex-col bg-bg p-4 shadow-2xl">
              <Logo />
              <div className="mt-6 flex-1 overflow-y-auto">
                <SidebarNav onNavigate={() => setDrawer(false)} />
              </div>
              <Button variant="outline" onClick={() => signOut()}>
                <LogOut className="h-4 w-4" /> Sign out
              </Button>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top bar */}
      <header className="no-print sticky top-0 z-20 flex items-center gap-2 border-b border-border bg-bg/75 px-4 py-3 backdrop-blur-xl sm:px-6">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setDrawer(true)} aria-label="Open menu">
          <Menu className="h-5 w-5" />
        </Button>
        <button
          onClick={() => setSearchOpen(true)}
          className="flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-3 text-left text-sm text-muted transition hover:border-primary sm:max-w-md"
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="truncate">Search everything…</span>
          <kbd className="ml-auto hidden rounded-md border border-border px-1.5 text-[10px] sm:inline">Ctrl K</kbd>
        </button>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <NotificationsBell />
          <QuickAdd />
        </div>
      </header>

      <main id="main" className="mx-auto max-w-7xl px-4 pb-32 pt-6 sm:px-6 lg:pb-12">
        <ErrorBoundary key={location.pathname.split('/')[1] ?? ''}>
          <Suspense
            fallback={
              <div className="grid min-h-[50vh] place-items-center">
                <Spinner className="h-8 w-8" />
              </div>
            }
          >
            <motion.div key={location.pathname.split('/')[1] ?? ''} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
              <Outlet />
            </motion.div>
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* Mobile bottom navigation */}
      <nav aria-label="Primary" className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-border bg-bg/90 px-2 pb-[max(env(safe-area-inset-bottom),6px)] pt-1.5 backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-md items-center justify-around">
          {NAV.filter((n) => n.short).map(({ to, short, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/today'} className={({ isActive }) => cn('flex w-16 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold', isActive ? 'bg-primary-soft text-primary' : 'text-muted')}>
              <Icon className="h-5 w-5" aria-hidden />
              {short}
            </NavLink>
          ))}
        </div>
      </nav>

      {/* Floating AI assistant */}
      <motion.button
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.94 }}
        onClick={() => setAssistantOpen(true)}
        className="no-print hero-gradient fixed bottom-24 right-4 z-40 grid h-16 w-16 cursor-pointer place-items-center rounded-full text-white shadow-xl ring-4 ring-bg lg:bottom-8 lg:right-8"
        aria-label="Open AI assistant"
      >
        <motion.span className="absolute inset-0 rounded-full hero-gradient" animate={{ scale: [1, 1.25, 1], opacity: [0.5, 0, 0.5] }} transition={{ duration: 2.6, repeat: Infinity }} />
        <img src="/mascot.svg" alt="" aria-hidden className="relative h-11 w-11 object-contain" />
      </motion.button>

      <FocusPill />
      <GlobalSearch />
      <AssistantPanel />
      <VuneCelebration />
      <VuneParty />
    </div>
    </FocusProvider>
  );
}
