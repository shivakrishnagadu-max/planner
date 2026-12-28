import { BookHeart, CalendarDays, Crown, HeartPulse, LifeBuoy, Settings, ShieldCheck, Sun, Target, Wallet, type LucideIcon } from 'lucide-react';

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

/** Plan options + checkout for signed-in users; also in Settings (Your plan). Like Focus, sidebar/mobile menu only, not the bottom bar. */
export const UPGRADE_NAV: NavItem = { to: '/upgrade', label: 'Upgrade', icon: Crown };

export const SETTINGS_NAV: NavItem = { to: '/settings', label: 'Settings', icon: Settings };

/** Kept apart from the main sections, at the end of the sidebar and the mobile menu. */
export const SUPPORT_NAV: NavItem = { to: '/support', label: 'Help & support', icon: LifeBuoy };

/** Shown to admins only; the API checks access again. */
export const ADMIN_NAV: NavItem = { to: '/admin', label: 'Admin', icon: ShieldCheck };
