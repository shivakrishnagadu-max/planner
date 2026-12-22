import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ExpenseInput, ExpenseTagInput, type Expense, type ExpenseTag, type PaymentMethodId } from '@lp/shared';
import { api } from '@/lib/api';
import { fromLocalInput, toLocalInput, useTimeZone } from '@/lib/dates';
import { useInvalidate } from '@/hooks/useMe';
import { Button, ErrorNote, Field, Input, Modal, Textarea } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useDebounced } from '@/features/memories/useDebounced';
import { EmojiPicker, suggestEmoji } from './EmojiPicker';
import { PAYMENT_METHODS, TAG_COLORS, mk, onColor, useCurrency, useMoneyFormat, useTags } from './moneyMeta';
interface Suggestion {
  description: string;
  amount: number;
  paymentMethod: PaymentMethodId | null;
  tagIds: string[];
}

export function TagChip({ tag, selected, onClick, size = 'md' }: { tag: Pick<ExpenseTag, 'name' | 'color' | 'emoji'>; selected?: boolean; onClick?: () => void; size?: 'sm' | 'md' }) {
  const cls = cn(
    'inline-flex max-w-full items-center gap-1 rounded-full border font-semibold transition',
    size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1.5 text-xs',
    onClick && 'cursor-pointer',
  );
  const style = selected || !onClick ? { background: tag.color, borderColor: tag.color, color: onColor(tag.color) } : { borderColor: `${tag.color}88`, color: 'var(--text)' };
  const body = (
    <>
      {tag.emoji && <span aria-hidden>{tag.emoji}</span>}
      <span className="truncate">{tag.name}</span>
      {onClick && selected && <Check className="h-3 w-3 shrink-0" />}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} aria-pressed={selected} className={cls} style={style}>
      {body}
    </button>
  ) : (
    <span className={cls} style={style}>
      {body}
    </span>
  );
}

/** Inline "new tag" form. Used in the expense dialog and on the Tags tab. */
export function NewTagForm({ onCreated, onCancel, initialName = '' }: { onCreated: (t: ExpenseTag) => void; onCancel?: () => void; initialName?: string }) {
  const qc = useQueryClient();
  const [name, setName] = useState(initialName);
  const [emoji, setEmoji] = useState(() => suggestEmoji(initialName) ?? '');
  const [emojiPicked, setEmojiPicked] = useState(false);
  const [color, setColor] = useState(TAG_COLORS[6]!);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const create = async () => {
    setError(null);
    const parsed = ExpenseTagInput.safeParse({ name, color, emoji: emoji || null });
    if (!parsed.success) return setError(new Error(parsed.error.issues[0]?.message ?? 'Check the tag name'));
    setBusy(true);
    try {
      const t = await api.post<ExpenseTag>('/money/tags', parsed.data);
      qc.setQueryData<ExpenseTag[]>(mk.tags, (old) => [...(old ?? []), t]);
      qc.invalidateQueries({ queryKey: mk.tags });
      onCreated(t);
      setName('');
      setEmoji('');
      setEmojiPicked(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 rounded-2xl border border-dashed border-border p-3">
      <div className="flex gap-2">
        <EmojiPicker
          value={emoji}
          name={name}
          onChange={(e) => {
            setEmoji(e);
            setEmojiPicked(true);
          }}
        />
        <Input
          aria-label="New tag name"
          placeholder="Tag name, e.g. Kids"
          value={name}
          maxLength={40}
          onChange={(e) => {
            setName(e.target.value);
            // Until the user picks one, follow the name ("Clothes" → 👕).
            if (!emojiPicked) setEmoji(suggestEmoji(e.target.value) ?? '');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void create();
            }
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Tag colour">
        {TAG_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={color === c}
            aria-label={`Colour ${c}`}
            onClick={() => setColor(c)}
            className={cn('h-6 w-6 cursor-pointer rounded-full ring-offset-2 ring-offset-[var(--bg)] transition', color === c && 'ring-2 ring-[var(--text)]')}
            style={{ background: c }}
          />
        ))}
        <span className="ml-auto flex gap-1.5">
          {onCancel && (
            <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button type="button" size="sm" onClick={create} loading={busy} disabled={!name.trim()}>
            <Plus className="h-3.5 w-3.5" /> Create tag
          </Button>
        </span>
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

export function TagPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const tags = useTags();
  const [adding, setAdding] = useState(false);
  const active = (tags.data ?? []).filter((t) => !t.archived || value.includes(t.id));
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id].slice(0, 10));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {active.map((t) => (
          <TagChip key={t.id} tag={t} selected={value.includes(t.id)} onClick={() => toggle(t.id)} />
        ))}
        {!adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed border-border px-3 py-1.5 text-xs font-semibold text-muted hover:border-primary hover:text-primary"
          >
            <Plus className="h-3 w-3" /> New tag
          </button>
        )}
      </div>
      {!active.length && !adding && <p className="text-xs text-muted">No tags yet — create one to group your spending (Food, Kids, Bills…).</p>}
      {adding && (
        <NewTagForm
          onCancel={() => setAdding(false)}
          onCreated={(t) => {
            onChange([...value, t.id].slice(0, 10));
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}

interface FormState {
  amount: string;
  description: string;
  tagIds: string[];
  when: string;
  method: PaymentMethodId | null;
  note: string;
}

export function ExpenseDialog({ open, onClose, expense, defaults }: { open: boolean; onClose: () => void; expense?: Expense | null; defaults?: Partial<FormState> }) {
  const tz = useTimeZone();
  const currency = useCurrency();
  const money = useMoneyFormat();
  const invalidate = useInvalidate();
  const [f, setF] = useState<FormState>({ amount: '', description: '', tagIds: [], when: '', method: null, note: '' });
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showSuggest, setShowSuggest] = useState(false);
  const [details, setDetails] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const amountRef = useRef<HTMLInputElement>(null);
  const q = useDebounced(f.description.trim(), 200);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    setShowSuggest(false);
    setDetails(Boolean(expense && (expense.paymentMethod || expense.note)));
    setF({
      amount: expense ? String(expense.amount) : (defaults?.amount ?? ''),
      description: expense?.description ?? defaults?.description ?? '',
      tagIds: expense?.tags.map((t) => t.id) ?? defaults?.tagIds ?? [],
      when: toLocalInput(expense?.spentAt ?? new Date(), tz),
      // No hidden defaults: payment method is only set when the user (or a suggestion) sets it.
      method: expense ? expense.paymentMethod : (defaults?.method ?? null),
      note: expense?.note ?? '',
    });
  }, [open, expense, defaults, tz]);

  useEffect(() => {
    if (!open || expense || q.length < 2) return setSuggestions([]);
    let live = true;
    api
      .get<Suggestion[]>(`/money/suggest?q=${encodeURIComponent(q)}`)
      .then((s) => live && setSuggestions(s.filter((x) => x.description.toLowerCase() !== q.toLowerCase() || x.tagIds.join() !== f.tagIds.join())))
      .catch(() => live && setSuggestions([]));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, open, expense]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));

  const applySuggestion = (s: Suggestion) => {
    setF((cur) => ({ ...cur, description: s.description, tagIds: s.tagIds, method: s.paymentMethod ?? cur.method, amount: cur.amount || String(s.amount) }));
    if (s.paymentMethod) setDetails(true);
    setShowSuggest(false);
  };

  const save = async (another: boolean) => {
    setError(null);
    const amount = Number(f.amount.replace(/,/g, ''));
    const parsed = ExpenseInput.safeParse({
      amount,
      description: f.description,
      note: f.note.trim() || null,
      spentAt: f.when ? fromLocalInput(f.when, tz) : new Date().toISOString(),
      paymentMethod: f.method,
      tagIds: f.tagIds,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return setError(new Error(issue?.path[0] === 'amount' ? 'Enter an amount above 0 with up to 2 decimals' : issue?.path[0] === 'description' ? 'What was it for?' : (issue?.message ?? 'Check the form')));
    }
    setSaving(true);
    try {
      if (expense) await api.put(`/money/expenses/${expense.id}`, parsed.data);
      else await api.post('/money/expenses', parsed.data);
      invalidate(mk.all);
      toast.success(expense ? 'Expense updated' : `Saved ${money(amount)} · ${parsed.data.description}`);
      if (another && !expense) {
        setF((s) => ({ ...s, amount: '', description: '', note: '', tagIds: [] }));
        setSuggestions([]);
        amountRef.current?.focus();
      } else onClose();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!expense) return;
    setSaving(true);
    try {
      await api.del(`/money/expenses/${expense.id}`);
      invalidate(mk.all);
      toast.success('Expense deleted');
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  const symbol = currency ? (new Intl.NumberFormat(undefined, { style: 'currency', currency }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? currency) : '';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={expense ? 'Edit expense' : 'Add expense'}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {expense &&
            (confirmDelete ? (
              <Button variant="danger" size="sm" onClick={remove} loading={saving}>
                Delete for good
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)} aria-label="Delete expense">
                <Trash2 className="h-4 w-4" />
              </Button>
            ))}
          <span className="flex-1" />
          {!expense && (
            <Button variant="outline" onClick={() => save(true)} disabled={saving}>
              Save &amp; add another
            </Button>
          )}
          <Button onClick={() => save(false)} loading={saving}>
            <Check className="h-4 w-4" /> Save
          </Button>
        </div>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,10rem)_1fr]">
          <Field label={`Amount${currency ? ` (${currency})` : ''}`}>
            {(id) => (
              <div className="relative">
                {symbol && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-muted">{symbol}</span>}
                <Input
                  id={id}
                  ref={amountRef}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  value={f.amount}
                  onChange={(e) => set('amount', e.target.value.replace(/[^\d.,]/g, ''))}
                  className={cn('h-12 text-lg font-bold', symbol && 'pl-8')}
                />
              </div>
            )}
          </Field>
          <Field label="What for?">
            {(id) => (
              <div className="relative">
                <Input
                  id={id}
                  placeholder="e.g. Vegetables, Cab to office"
                  value={f.description}
                  maxLength={200}
                  autoComplete="off"
                  onChange={(e) => {
                    set('description', e.target.value);
                    setShowSuggest(true);
                  }}
                  onFocus={() => setShowSuggest(true)}
                  onBlur={() => setTimeout(() => setShowSuggest(false), 150)}
                  className="h-12"
                  role="combobox"
                  aria-expanded={showSuggest && suggestions.length > 0}
                  aria-controls="expense-suggestions"
                />
                {showSuggest && suggestions.length > 0 && (
                  <ul id="expense-suggestions" role="listbox" className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
                    {suggestions.map((s) => (
                      <li key={s.description} role="option" aria-selected={false}>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => applySuggestion(s)}
                          className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-surface-2"
                        >
                          <span className="truncate font-medium">{s.description}</span>
                          <span className="shrink-0 text-xs text-muted">last {money(s.amount)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Field>
        </div>

        <div>
          <p className="mb-1.5 text-sm font-semibold">Tags</p>
          <TagPicker value={f.tagIds} onChange={(ids) => set('tagIds', ids)} />
        </div>

        {!details ? (
          <button type="button" onClick={() => setDetails(true)} className="cursor-pointer text-sm font-semibold text-primary">
            + More details <span className="font-normal text-muted">(date, paid by, note)</span>
          </button>
        ) : (
        <>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="When">{(id) => <Input id={id} type="datetime-local" value={f.when} onChange={(e) => set('when', e.target.value)} />}</Field>
          <div>
            <p className="mb-1.5 text-sm font-semibold">Paid by</p>
            <div className="flex flex-wrap gap-1.5">
              {PAYMENT_METHODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={f.method === m.id}
                  onClick={() => set('method', f.method === m.id ? null : m.id)}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition',
                    f.method === m.id ? 'border-primary bg-primary text-on-primary' : 'border-border hover:border-primary',
                  )}
                >
                  <m.icon className="h-3.5 w-3.5" /> {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <Field label="Note (optional)">
          {(id) => <Textarea id={id} rows={2} maxLength={1000} placeholder="Anything to remember about it" value={f.note} onChange={(e) => set('note', e.target.value)} />}
        </Field>
        </>
        )}
        <ErrorNote error={error} />
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}
