import { BookHeart, CalendarDays, HeartPulse, Settings, Sun, Target, Wallet, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the mobile bottom bar, with this short label. */
  short?: string;
}

/** Five sections. Old pages (calendar, tasks, habits, diary, …) live inside these. */
export const NAV: NavItem[] = [
  { to: '/today', label: 'Today', icon: Sun, short: 'Today' },
  { to: '/plan', label: 'Plan', icon: CalendarDays, short: 'Plan' },
  // In the sidebar and the mobile menu (not the bottom bar); tasks have a Focus button too.
  { to: '/focus', label: 'Focus zone', icon: Target },
  { to: '/track', label: 'Track', icon: HeartPulse, short: 'Track' },
  { to: '/money', label: 'Money', icon: Wallet, short: 'Money' },
  { to: '/journal', label: 'Journal', icon: BookHeart, short: 'Journal' },
];

export const SETTINGS_NAV: NavItem = { to: '/settings', label: 'Settings', icon: Settings };
