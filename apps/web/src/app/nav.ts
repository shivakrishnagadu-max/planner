import { BookHeart, Bookmark, CalendarDays, Crown, HeartPulse, LifeBuoy, Settings, ShieldCheck, Sun, Target, Wallet, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the mobile bottom bar, with this short label. */
  short?: string;
}

/** Plan options + checkout for signed-in users (Upgrade tab only, not Settings). Like Focus, sidebar/mobile menu only, not the bottom bar. */
export const UPGRADE_NAV: NavItem = { to: '/upgrade', label: 'Upgrade', icon: Crown };

/**
 * Main sections, in sidebar/mobile-drawer order. Old pages (calendar, tasks,
 * habits, diary, …) live inside these. Upgrade is part of this list itself —
 * not appended by a caller — so every rendering of the main navigation
 * (desktop sidebar and mobile drawer alike) always shows it.
 */
export const NAV: NavItem[] = [
  { to: '/today', label: 'Today', icon: Sun, short: 'Today' },
  { to: '/plan', label: 'Plan', icon: CalendarDays, short: 'Plan' },
  // Sidebar + mobile drawer only (no short label = not in the bottom bar).
  { to: '/saved', label: 'Saved to try', icon: Bookmark },
  // In the sidebar and the mobile menu (not the bottom bar); tasks have a Focus button too.
  { to: '/focus', label: 'Focus zone', icon: Target },
  { to: '/track', label: 'Track', icon: HeartPulse, short: 'Track' },
  { to: '/money', label: 'Money', icon: Wallet, short: 'Money' },
  { to: '/journal', label: 'Journal', icon: BookHeart, short: 'Journal' },
  UPGRADE_NAV,
];

export const SETTINGS_NAV: NavItem = { to: '/settings', label: 'Settings', icon: Settings };

/** Kept apart from the main sections, at the end of the sidebar and the mobile menu. */
export const SUPPORT_NAV: NavItem = { to: '/support', label: 'Help & support', icon: LifeBuoy };

/** Shown to admins only; the API checks access again. */
export const ADMIN_NAV: NavItem = { to: '/admin', label: 'Admin', icon: ShieldCheck };
