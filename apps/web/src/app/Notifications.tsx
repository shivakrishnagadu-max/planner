/**
 * In-app notifications + browser notifications.
 *
 * Reminders are scheduled and fired on the server (timer Function). The browser polls every
 * 30 s while the app is open and shows an OS notification when permission is granted.
 * Limitation (documented in README): with the tab closed, no OS notification is shown; the
 * notification waits in the in-app inbox. Web Push would be required for closed-tab delivery.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Check, CheckCheck, Clock, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import type { AppNotification } from '@lp/shared';
import { api } from '@/lib/api';
import { qk, useMe } from '@/hooks/useMe';
import { fmtDateTime, useTimeZone } from '@/lib/dates';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';

type N = AppNotification & { channels: string[] | null };

export function NotificationsBell() {
  const me = useMe();
  const tz = useTimeZone();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const seen = useRef<Set<string> | null>(null);
  const list = useQuery({ queryKey: qk.notifications, queryFn: () => api.get<N[]>('/notifications'), refetchInterval: 30_000, refetchIntervalInBackground: true });
  const unread = (list.data ?? []).filter((n) => !n.readAt);

  // Surface newly arrived notifications.
  useEffect(() => {
    if (!list.data) return;
    if (!seen.current) {
      seen.current = new Set(list.data.map((n) => n.id));
      return;
    }
    const prefs = me.data?.preferences;
    for (const n of list.data) {
      if (seen.current.has(n.id)) continue;
      seen.current.add(n.id);
      if (n.readAt) continue;
      if (prefs?.inAppNotifications !== false) toast(n.title, { description: n.body ?? undefined, icon: n.link ? '💬' : '⏰' });
      const wantsBrowser = prefs?.browserNotifications !== false && (n.channels ?? ['browser']).includes('browser');
      if (wantsBrowser && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(n.title, { body: n.body ?? (n.link ? 'Open Dayvune to read it' : 'Dayvune reminder'), icon: '/favicon.svg', tag: n.id });
        } catch {
          /* some browsers only allow notifications from a service worker */
        }
      }
      if (n.link) {
        qc.invalidateQueries({ queryKey: qk.support });
        continue;
      }
      qc.invalidateQueries({ queryKey: qk.reminders });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    }
  }, [list.data, me.data, qc]);

  const rootRef = useRef<HTMLDivElement>(null);
  // Close when touching/clicking anywhere outside the panel, or pressing Escape.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const [confirmClear, setConfirmClear] = useState(false);
  useEffect(() => {
    if (!open) setConfirmClear(false);
  }, [open]);
  const clearAll = async () => {
    try {
      await api.post('/notifications/clear');
      qc.setQueryData(qk.notifications, []);
      qc.invalidateQueries({ queryKey: qk.notifications });
      setConfirmClear(false);
      toast.success('Notifications cleared');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const dismiss = async (id: string) => {
    qc.setQueryData<N[]>(qk.notifications, (xs) => (xs ?? []).filter((n) => n.id !== id));
    try {
      await api.del(`/notifications/${id}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
    qc.invalidateQueries({ queryKey: qk.notifications });
  };

  const markRead = async (id: string) => {
    await api.post(`/notifications/${id}/read`);
    qc.invalidateQueries({ queryKey: qk.notifications });
  };
  const openLink = (n: N) => {
    setOpen(false);
    navigate(n.link!);
    if (!n.readAt) markRead(n.id).catch(() => undefined);
  };
  const act = async (n: N, action: 'done' | 'snooze') => {
    try {
      if (n.reminderId) {
        if (action === 'done') await api.post(`/reminders/${n.reminderId}/complete`);
        else await api.post(`/reminders/${n.reminderId}/snooze`, { minutes: 10 });
      }
      await markRead(n.id);
      qc.invalidateQueries({ queryKey: qk.reminders });
      toast.success(action === 'done' ? 'Marked done' : 'Snoozed for 10 minutes');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="relative shrink-0" ref={rootRef}>
      <Button variant="outline" size="icon" onClick={() => setOpen((o) => !o)} aria-label={`Notifications${unread.length ? ` (${unread.length} unread)` : ''}`} aria-expanded={open}>
        <Bell className="h-5 w-5" />
        {unread.length > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{unread.length}</span>}
      </Button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="card fixed inset-x-4 top-16 z-40 w-auto max-w-none p-2 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[min(92vw,360px)] sm:max-w-[calc(100vw-2rem)]">
            <div className="flex items-center gap-3 px-2 py-1">
              <p className="flex-1 text-sm font-bold">Notifications</p>
              {unread.length > 0 && (
                <button
                  className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary"
                  onClick={async () => {
                    await api.post('/notifications/read-all');
                    qc.invalidateQueries({ queryKey: qk.notifications });
                  }}
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                </button>
              )}
              {(list.data ?? []).length > 0 &&
                (confirmClear ? (
                  <button className="cursor-pointer rounded-md bg-danger px-2 py-0.5 text-xs font-semibold text-white" onClick={clearAll}>
                    Clear all?
                  </button>
                ) : (
                  <button className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-muted hover:text-danger" onClick={() => setConfirmClear(true)}>
                    <Trash2 className="h-3.5 w-3.5" /> Clear
                  </button>
                ))}
            </div>
            <ul className="scroll-thin max-h-96 overflow-y-auto">
              {(list.data ?? []).length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">You're all caught up ✨</li>}
              {(list.data ?? []).slice(0, 30).map((n) => (
                <li key={n.id} className={cn('group relative rounded-xl py-2.5 pl-3 pr-9', !n.readAt && 'bg-primary-soft')}>
                  <button
                    onClick={() => dismiss(n.id)}
                    aria-label={`Dismiss ${n.title}`}
                    className="absolute right-2 top-2 cursor-pointer rounded-md p-1 text-muted opacity-100 hover:bg-surface-2 hover:text-text sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <p className="line-clamp-2 text-sm font-semibold">{n.title}</p>
                  {n.body && <p className="text-xs text-muted">{n.body}</p>}
                  <p className="mt-0.5 text-[11px] text-muted">{fmtDateTime(n.scheduledFor, tz)}</p>
                  {n.link && (
                    <Button size="sm" variant="soft" className="mt-2" onClick={() => openLink(n)}>
                      Open
                    </Button>
                  )}
                  {!n.readAt && n.reminderId && (
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" variant="soft" onClick={() => act(n, 'done')}>
                        <Check className="h-3.5 w-3.5" /> Done
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => act(n, 'snooze')}>
                        <Clock className="h-3.5 w-3.5" /> Snooze 10m
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
