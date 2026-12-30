import { useQuery } from '@tanstack/react-query';
import { Banknote, BookOpen, Bus, CircleDashed, Clapperboard, CreditCard, Gift, HeartPulse, Home, Landmark, Lightbulb, Pill, ShoppingBag, ShoppingCart, Smartphone, Tag, Tv, UtensilsCrossed, Wallet, type LucideIcon } from 'lucide-react';
import { formatMoney, type Bill, type Budget, type ExpenseTag, type MoneySummary, type PaymentMethodId } from '@lp/shared';
import { api } from '@/lib/api';
import { useMe } from '@/hooks/useMe';

export const PAYMENT_METHODS: { id: PaymentMethodId; label: string; icon: LucideIcon }[] = [
  { id: 'upi', label: 'UPI', icon: Smartphone },
  { id: 'card', label: 'Card', icon: CreditCard },
  { id: 'cash', label: 'Cash', icon: Banknote },
  { id: 'bank', label: 'Bank', icon: Landmark },
  { id: 'wallet', label: 'Wallet', icon: Wallet },
  { id: 'other', label: 'Other', icon: CircleDashed },
];
export const methodLabel = (m: string | null | undefined) => PAYMENT_METHODS.find((p) => p.id === m)?.label ?? 'Not set';

/** Distinct, readable on light and dark themes. */
export const TAG_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#0ea5e9', '#6366f1', '#a855f7', '#ec4899', '#64748b'];

/** Suggested tags shown as one-tap chips; nothing is created until the user taps one. */
export const STARTER_TAGS: { name: string; emoji: string; color: string }[] = [
  { name: 'Food', emoji: '🍽️', color: '#F59E0B' },
  { name: 'Groceries', emoji: '🛒', color: '#3B82F6' },
  { name: 'Travel', emoji: '🚕', color: '#7C3AED' },
  { name: 'Home', emoji: '🏠', color: '#22C55E' },
  { name: 'Health', emoji: '💊', color: '#F43F5E' },
  { name: 'Fun', emoji: '🎬', color: '#A855F7' },
  { name: 'Bills', emoji: '💡', color: '#6366F1' },
  { name: 'Shopping', emoji: '🛍️', color: '#F97316' },
  { name: 'Learning', emoji: '📚', color: '#84CC16' },
  { name: 'Gifts', emoji: '🎁', color: '#EC4899' },
  { name: 'Work', emoji: '💼', color: '#64748B' },
  { name: 'Other', emoji: '✨', color: '#94A3B8' },
];

export const FREQUENCIES: { id: Bill['frequency']; label: string }[] = [
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'quarterly', label: 'Every 3 months' },
  { id: 'yearly', label: 'Yearly' },
];

export const mk = {
  all: ['money'] as const,
  summary: (month: string) => ['money', 'summary', month] as const,
  expenses: (params: Record<string, unknown>) => ['money', 'expenses', params] as const,
  tags: ['money', 'tags'] as const,
  bills: ['money', 'bills'] as const,
  budgets: ['money', 'budgets'] as const,
};

export function useCurrency(): string | null {
  return useMe().data?.preferences.currency ?? null;
}

/** Format with the user's currency (or a plain number until they pick one). */
export function useMoneyFormat() {
  const currency = useCurrency();
  return (n: number, compact = false) => (currency ? formatMoney(n, currency, { compact }) : n.toLocaleString(undefined, { maximumFractionDigits: 2 }));
}

export function useTags() {
  return useQuery({ queryKey: mk.tags, queryFn: () => api.get<ExpenseTag[]>('/money/tags') });
}
export function useBills() {
  return useQuery({ queryKey: mk.bills, queryFn: () => api.get<Bill[]>('/money/bills') });
}
export function useBudgets() {
  return useQuery({ queryKey: mk.budgets, queryFn: () => api.get<Budget[]>('/money/budgets') });
}
export function useMoneySummary(month: string) {
  return useQuery({ queryKey: mk.summary(month), queryFn: () => api.get<MoneySummary>(`/money/summary?month=${month}`) });
}

export function monthLabel(month: string, opts: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' }) {
  return new Intl.DateTimeFormat(undefined, { ...opts, timeZone: 'UTC' }).format(new Date(`${month}-15T12:00:00Z`));
}

/** Readable text colour on a tag swatch. */
export function onColor(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#111827' : '#ffffff';
}

/** Lucide icon for a money tag, by name/emoji keywords; Tag fallback. */
export function tagIcon(name: string, emoji?: string | null): LucideIcon {
  const n = `${name} ${emoji ?? ''}`.toLowerCase();
  if (/food|eat|restaurant|cafe|coffee|🍔|🍽|☕/.test(n)) return UtensilsCrossed;
  if (/grocer|kirana|🛒/.test(n)) return ShoppingCart;
  if (/travel|transport|cab|taxi|bus|train|flight|fuel|petrol|🚕|🚗|✈/.test(n)) return Bus;
  if (/bill|electric|rent|internet|wifi|recharge|💡/.test(n)) return Lightbulb;
  if (/shop|🛍/.test(n)) return ShoppingBag;
  if (/health|medicine|doctor|pharmacy|hospital|💊|🏥/.test(n)) return Pill;
  if (/fun|movie|cinema|game|concert|🎬|🎮/.test(n)) return Clapperboard;
  if (/home|house|🏠/.test(n)) return Home;
  if (/gift|🎁/.test(n)) return Gift;
  if (/learn|book|course|school|📚/.test(n)) return BookOpen;
  if (/subscri|netflix|spotify|tv|📺/.test(n)) return Tv;
  if (/kid|child|🧸/.test(n)) return HeartPulse;
  return Tag;
}
