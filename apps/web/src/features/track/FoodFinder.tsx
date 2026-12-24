/**
 * Two ways to log food without knowing its numbers:
 *   DescribeIt      — type "2 rotis, a bowl of dal and curd"; your foods and the starter list are
 *                     matched first, and only the rest is estimated by AI. You check every number
 *                     before anything is logged.
 *   StarterBrowser  — common foods in household portions, with sourced numbers; one tap logs it.
 */
import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, Minus, Plus, Search, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { MEAL_LABEL, STARTER_FOODS, matchFood, portionWeight, type BodyDay, type FoodEstimate, type FoodEstimateItem, type MealOfDay, type StarterFood } from '@lp/shared';
import { api } from '@/lib/api';
import { useInvalidate } from '@/hooks/useMe';
import { Button, Input } from '@/components/ui';
import { cn } from '@/lib/cn';

const SOURCE_BADGE: Record<FoodEstimateItem['match'], { label: string; tone: string }> = {
  'my-food': { label: 'Your food', tone: 'var(--primary)' },
  starter: { label: 'Starter list', tone: 'var(--success)' },
  ai: { label: 'AI estimate', tone: 'var(--accent)' },
  none: { label: 'Needs numbers', tone: 'var(--warning)' },
};

type Row = FoodEstimateItem & { key: number; edited: boolean };

function useLogBatch(date: string) {
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: unknown) => api.post<BodyDay>('/food-logs/batch', body),
    onSuccess: (day) => {
      qc.setQueryData(['body', date], day);
      invalidate(['body']);
    },
    onError: (e) => toast.error((e as Error).message),
  });
}

function NumberCell({ value, onChange, label, step = 1, disabled }: { value: number; onChange: (v: number) => void; label: string; step?: number; disabled?: boolean }) {
  return (
    <label className="flex flex-col text-[10px] font-semibold text-muted">
      {label}
      <input
        type="number"
        inputMode="decimal"
        min={0}
        step={step}
        value={Number.isFinite(value) ? value : 0}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-8 w-16 rounded-lg border border-border bg-surface px-2 text-sm font-semibold text-text disabled:opacity-70"
      />
    </label>
  );
}

export function DescribeIt({ date, meal, onDone }: { date: string; meal: MealOfDay; onDone?: () => void }) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [ai, setAi] = useState<FoodEstimate['ai'] | null>(null);
  const log = useLogBatch(date);
  const find = useMutation({
    mutationFn: (t: string) => api.post<FoodEstimate>('/food-estimate', { text: t }),
    onSuccess: (r) => {
      setRows(r.items.map((i, k) => ({ ...i, key: k, edited: false })));
      setAi(r.ai);
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs?.map((r) => (r.key === key ? { ...r, ...patch } : r)) ?? null);
  const needsNumbers = (rows ?? []).filter((r) => r.match === 'none' && !(r.kcal > 0));
  const total = (rows ?? []).reduce((s, r) => s + r.kcal * r.servings, 0);

  const submit = () => {
    if (!rows?.length) return;
    if (needsNumbers.length) return toast.error(`Add calories for ${needsNumbers.map((r) => r.name).join(', ')}, or remove ${needsNumbers.length === 1 ? 'it' : 'them'}`);
    const items = rows.map((r) =>
      r.match === 'my-food' && r.foodId
        ? { foodId: r.foodId, servings: r.servings }
        : {
            servings: r.servings,
            food: {
              name: r.name.slice(0, 80),
              portion: r.portion,
              emoji: r.emoji,
              kcal: Math.round(r.kcal),
              proteinG: r.proteinG,
              fiberG: r.fiberG,
              source: r.match === 'none' ? null : r.edited ? `Adjusted · ${r.source ?? ''}`.slice(0, 120) : r.source,
            },
          },
    );
    log.mutate(
      { date, meal, items },
      {
        onSuccess: () => {
          toast.success(`Logged ${rows.length} food${rows.length === 1 ? '' : 's'} to ${MEAL_LABEL[meal].toLowerCase()}`);
          setRows(null);
          setAi(null);
          setText('');
          onDone?.();
        },
      },
    );
  };

  return (
    <div className="rounded-2xl border border-border p-3" style={{ background: 'color-mix(in srgb, var(--accent) 7%, var(--surface))' }}>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) find.mutate(text.trim());
        }}
      >
        <div className="relative min-w-0 flex-1">
          <Sparkles className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-accent" />
          <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="Describe it: 2 rotis, a bowl of dal and curd" className="pl-9" aria-label="Describe what you ate" />
        </div>
        <Button type="submit" loading={find.isPending} disabled={!text.trim()}>
          Find
        </Button>
      </form>

      <AnimatePresence>
        {rows && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <ul className="mt-3 space-y-2" aria-label="Foods found">
              {rows.map((r) => {
                const badge = SOURCE_BADGE[r.match];
                const own = r.match === 'my-food';
                return (
                  <li key={r.key} className="rounded-xl border border-border bg-surface p-2.5">
                    <div className="flex items-start gap-2">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-lg" aria-hidden>
                        {r.emoji ?? '🍽️'}
                      </span>
                      <div className="min-w-0 flex-1">
                        <input value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} disabled={own} aria-label="Food name" className="w-full truncate bg-transparent text-sm font-semibold outline-none disabled:opacity-100" />
                        <p className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted">
                          <span className="rounded-full px-1.5 py-px font-semibold" style={{ background: `color-mix(in srgb, ${badge.tone} 16%, transparent)`, color: badge.tone }}>
                            {badge.label}
                            {r.edited ? ' · adjusted' : ''}
                          </span>
                          {r.portion && (
                            <span>
                              per {r.portion}
                              {portionWeight(r) && <span className="font-semibold text-text/70"> ({portionWeight(r)})</span>}
                            </span>
                          )}
                          <span className="truncate">· from “{r.text}”</span>
                        </p>
                      </div>
                      <button onClick={() => setRows((rs) => rs?.filter((x) => x.key !== r.key) ?? null)} aria-label={`Remove ${r.name}`} className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-lg text-muted hover:text-danger">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-end gap-2 pl-10">
                      <div className="flex flex-col text-[10px] font-semibold text-muted">
                        Servings
                        <div className="flex h-8 items-center rounded-lg border border-border">
                          <button onClick={() => update(r.key, { servings: Math.max(0.5, Math.round((r.servings - 0.5) * 2) / 2) })} aria-label="Fewer servings" className="grid h-8 w-7 cursor-pointer place-items-center">
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-7 text-center text-sm font-bold tabular-nums text-text">{r.servings}</span>
                          <button onClick={() => update(r.key, { servings: Math.min(20, Math.round((r.servings + 0.5) * 2) / 2) })} aria-label="More servings" className="grid h-8 w-7 cursor-pointer place-items-center">
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <NumberCell label="kcal" value={r.kcal} disabled={own} onChange={(v) => update(r.key, { kcal: v, edited: r.match !== 'none' })} />
                      <NumberCell label="Protein g" step={0.5} value={r.proteinG} disabled={own} onChange={(v) => update(r.key, { proteinG: v, edited: r.match !== 'none' })} />
                      <NumberCell label="Fibre g" step={0.5} value={r.fiberG} disabled={own} onChange={(v) => update(r.key, { fiberG: v, edited: r.match !== 'none' })} />
                      <span className="pb-1.5 text-xs text-muted">= {Math.round(r.kcal * r.servings)} kcal</span>
                    </div>
                  </li>
                );
              })}
            </ul>
            {ai?.note && <p className="mt-2 rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning">{ai.note}</p>}
            {ai?.used && <p className="mt-2 text-[11px] text-muted">AI estimates are approximate: check them against your portion. {ai.remainingToday} left today.</p>}
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              <span className="mr-auto text-sm font-semibold">{Math.round(total)} kcal in all</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setRows(null);
                  setAi(null);
                }}
              >
                Cancel
              </Button>
              <Button size="sm" onClick={submit} loading={log.isPending} disabled={!rows.length}>
                Log to {MEAL_LABEL[meal].toLowerCase()}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function StarterBrowser({ date, meal }: { date: string; meal: MealOfDay }) {
  const [q, setQ] = useState('');
  const log = useLogBatch(date);
  const list = useMemo(() => {
    const t = q.trim();
    if (!t) return STARTER_FOODS;
    const best = matchFood(t, STARTER_FOODS);
    const words = t.toLowerCase().split(/\s+/);
    // Match from the start of a word ("dal" finds "Moong dal", not "dalia").
    const tokens = (f: StarterFood) => [f.name, ...f.aliases].flatMap((n) => n.toLowerCase().split(/[^a-z0-9]+/));
    const rest = STARTER_FOODS.filter((f) => f !== best && words.every((w) => tokens(f).some((t) => t.startsWith(w))));
    return best ? [best, ...rest] : rest;
  }, [q]);
  const add = (f: StarterFood) =>
    log.mutate(
      { date, meal, items: [{ servings: 1, food: { name: f.name, portion: f.portion, emoji: f.emoji, kcal: f.kcal, proteinG: f.proteinG, fiberG: f.fiberG, source: f.source } }] },
      { onSuccess: () => toast.success(`${f.emoji} ${f.name} → ${MEAL_LABEL[meal].toLowerCase()} (now in your foods)`) },
    );

  if (!STARTER_FOODS.length) return null;
  return (
    <div className="mt-3 rounded-2xl border border-border bg-surface-2 p-3">
      <div className="mb-2 flex items-center gap-2">
        <BookOpen className="h-4 w-4 text-muted" />
        <p className="text-sm font-bold">Common foods</p>
        <div className="relative ml-auto w-44">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="h-8 pl-8 text-sm" aria-label="Search common foods" />
        </div>
      </div>
      <ul className="scroll-thin grid max-h-72 grid-cols-1 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
        {list.map((f) => (
          <li key={f.id}>
            <button onClick={() => add(f)} disabled={log.isPending} title={f.source} className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-surface disabled:opacity-60">
              <span className="text-lg" aria-hidden>
                {f.emoji}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{f.name}</span>
                <span className="block truncate text-[11px] text-muted">
                  {f.portion} {portionWeight(f) && `(${portionWeight(f)})`} · {f.kcal} kcal · {f.proteinG} g protein · {f.fiberG} g fibre
                </span>
                {f.note && <span className="block truncate text-[10px] italic text-muted">{f.note}</span>}
              </span>
              <Plus className="h-4 w-4 shrink-0 text-primary" />
            </button>
          </li>
        ))}
        {!list.length && <li className="px-2 py-1.5 text-sm text-muted">Not in the list. Try “Describe it”, or add it as a new food.</li>}
      </ul>
      <p className={cn('mt-2 text-[10px] text-muted')}>
        Numbers per portion from the Indian Nutrient Databank (INDB 2024, CC BY 4.0) and USDA FoodData Central; the ≈ weights are their portion sizes (a bowl here is a katori-sized serving, not a
        fixed amount). Hover a food for its source. Your own recipe and bowl may differ.
      </p>
    </div>
  );
}
