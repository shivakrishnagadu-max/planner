import {
  BookHeart,
  Bell,
  CalendarDays,
  CheckSquare,
  HeartPulse,
  Home,
  Images,
  Mountain,
  Palette,
  Repeat,
  Settings,
  Sun,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the mobile bottom bar, with this short label. */
  short?: string;
}

export const NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: Home, short: 'Home' },
  { to: '/my-day', label: 'My Day', icon: Sun, short: 'My Day' },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays, short: 'Calendar' },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare },
  { to: '/reminders', label: 'Reminders', icon: Bell },
  { to: '/health', label: 'Health Tracker', icon: HeartPulse, short: 'Health' },
  { to: '/memories', label: 'Memories & Photos', icon: Images },
  { to: '/diary', label: 'Daily Diary', icon: BookHeart, short: 'Diary' },
  { to: '/habits', label: 'Habits', icon: Repeat },
  { to: '/goals', label: 'Goals', icon: Mountain },
  { to: '/themes', label: 'Theme Gallery', icon: Palette },
  { to: '/settings', label: 'Settings', icon: Settings },
];
