import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me, Preferences, PreferencesInput } from '@lp/shared';
import { api } from '@/lib/api';
import { applyTheme } from '@/themes/themes';
import { useAuth } from '@/lib/auth';

export const qk = {
  me: ['me'] as const,
  dashboard: (date: string) => ['dashboard', date] as const,
  events: (from: string, to: string, q?: string, cat?: string) => ['events', from, to, q ?? '', cat ?? ''] as const,
  tasks: (params: Record<string, unknown>) => ['tasks', params] as const,
  taskStats: (date: string) => ['tasks', 'stats', date] as const,
  reminders: ['reminders'] as const,
  notifications: ['notifications'] as const,
  support: ['support'] as const,
  admin: (view: string, params?: unknown) => ['admin', view, params ?? null] as const,
  water: (date: string) => ['water', date] as const,
  waterHistory: (from: string, to: string) => ['water', 'history', from, to] as const,
  sleep: (from: string, to: string) => ['sleep', from, to] as const,
  mood: (from: string, to: string) => ['mood', from, to] as const,
  medicines: ['medicines'] as const,
  doses: (date: string) => ['medicines', 'doses', date] as const,
  medicineLogs: (from: string, to: string) => ['medicines', 'logs', from, to] as const,
  habits: (from: string, to: string) => ['habits', from, to] as const,
  goals: ['goals'] as const,
  photos: (params: Record<string, unknown>) => ['photos', params] as const,
  diary: (date: string) => ['diary', date] as const,
  year: (year: number) => ['diary', 'year', year] as const,
};

/**
 * Prefix keys to invalidate after a write — the diary and dashboard are derived from every
 * module, so they refresh whenever any underlying record changes.
 */
export const DERIVED = [['dashboard'], ['diary']] as const;

export function useMe() {
  const { signedIn } = useAuth();
  return useQuery({
    queryKey: qk.me,
    queryFn: async () => {
      const me = await api.get<Me>('/me');
      applyTheme(me.preferences.theme);
      return me;
    },
    enabled: signedIn,
    staleTime: 5 * 60_000,
  });
}

export function useUpdatePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PreferencesInput) => api.put<Preferences>('/me/preferences', input),
    onMutate: async (input) => {
      // Optimistic: theme/layout changes are instant and safe to roll back.
      if (input.theme) applyTheme(input.theme);
      const prev = qc.getQueryData<Me>(qk.me);
      if (prev) qc.setQueryData<Me>(qk.me, { ...prev, preferences: { ...prev.preferences, ...input } as Preferences });
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(qk.me, ctx.prev);
        applyTheme(ctx.prev.preferences.theme);
      }
    },
    onSuccess: (prefs) => {
      const prev = qc.getQueryData<Me>(qk.me);
      if (prev) qc.setQueryData<Me>(qk.me, { ...prev, preferences: prefs });
    },
  });
}

/** Invalidate the given keys plus everything derived from them. */
export function useInvalidate() {
  const qc = useQueryClient();
  return (...keys: readonly (readonly unknown[])[]) => {
    for (const k of [...keys, ...DERIVED]) qc.invalidateQueries({ queryKey: k as unknown[] });
  };
}
