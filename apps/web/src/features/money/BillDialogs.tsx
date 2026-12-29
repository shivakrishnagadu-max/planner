import { useEffect, useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { BillInput, BudgetInput, type Bill, type Budget, type PaymentMethodId } from '@lp/shared';
import { api } from '@/lib/api';
import { useToday } from '@/lib/dates';
import { useInvalidate } from '@/hooks/useMe';
import { Button, ErrorNote, Field, Input, Modal, Select, Switch } from '@/components/ui';
import { FREQUENCIES, PAYMENT_METHODS, mk, useBills, useCurrency, useMoneyFormat, useTags } from './moneyMeta';
import { correctBillName, suggestBillNames } from './billNameSuggestions';

const toNumber = (s: string) => Number(s.replace(/,/g, ''));

export function BillDialog({ open, onClose, bill }: { open: boolean; onClose: () => void; bill?: Bill | null }) {
  const today = useToday();
  const tags = useTags();
  const bills = useBills();
  const [showNameSuggest, setShowNameSuggest] = useState(false);
  const invalidate = useInvalidate();
  const currency = useCurrency();
  const [name, setName] = useState('');
  const nameSuggestions = suggestBillNames(name, (bills.data ?? []).map((b) => b.name));
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<Bill['frequency']>('monthly');
  const [nextDue, setNextDue] = useState(today);
  const [tagId, setTagId] = useState('');
  const [method, setMethod] = useState<PaymentMethodId | ''>('');
  const [remind, setRemind] = useState(true);
  const [days, setDays] = useState('2');
  const [active, setActive] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    setName(bill?.name ?? '');
    setAmount(bill ? String(bill.amount) : '');
    setFrequency(bill?.frequency ?? 'monthly');
    setNextDue(bill?.nextDue ?? today);
    setTagId(bill?.tagId ?? '');
    setMethod(bill?.paymentMethod ?? '');
    setRemind(bill ? bill.remindDaysBefore !== null : true);
    setDays(String(bill?.remindDaysBefore ?? 2));
    setActive(bill?.active ?? true);
  }, [open, bill, today]);

  const save = async () => {
    setError(null);
    const parsed = BillInput.safeParse({
      name: correctBillName(name),
      amount: toNumber(amount),
      frequency,
      nextDue,
      tagId: tagId || null,
      paymentMethod: method || null,
      remindDaysBefore: remind ? Number(days) : null,
      active,
    });
    if (!parsed.success) return setError(new Error(parsed.error.issues[0]?.path[0] === 'amount' ? 'Enter the usual amount (above 0)' : (parsed.error.issues[0]?.message ?? 'Check the form')));
    setSaving(true);
    try {
      if (bill) await api.put(`/money/bills/${bill.id}`, parsed.data);
      else await api.post('/money/bills', parsed.data);
      invalidate(mk.all, ['reminders']);
      toast.success(bill ? 'Bill updated' : 'Bill added');
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!bill) return;
    setSaving(true);
    try {
      await api.del(`/money/bills/${bill.id}`);
      invalidate(mk.all, ['reminders']);
      toast.success('Bill removed — past payments are kept');
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={bill ? 'Edit bill' : 'Add a bill or subscription'}
      footer={
        <div className="flex w-full items-center gap-2">
          {bill &&
            (confirmDelete ? (
              <Button variant="danger" size="sm" onClick={remove} loading={saving}>
                Remove bill
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)} aria-label="Remove bill">
                <Trash2 className="h-4 w-4" />
              </Button>
            ))}
          <span className="flex-1" />
          <Button onClick={save} loading={saving}>
            <Check className="h-4 w-4" /> Save
          </Button>
        </div>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name">
            {(id) => (
              <div className="relative">
                <Input
                  id={id}
                  placeholder="Rent, Netflix, Electricity…"
                  maxLength={120}
                  value={name}
                  autoComplete="off"
                  autoCorrect="on"
                  autoCapitalize="words"
                  spellCheck
                  onChange={(e) => {
                    setName(e.target.value);
                    setShowNameSuggest(true);
                  }}
                  onFocus={() => setShowNameSuggest(true)}
                  onBlur={() => {
                    setTimeout(() => setShowNameSuggest(false), 150);
                    setName((n) => correctBillName(n));
                  }}
                  role="combobox"
                  aria-expanded={showNameSuggest && nameSuggestions.length > 0}
                  aria-controls="bill-name-suggestions"
                />
                {showNameSuggest && nameSuggestions.length > 0 && (
                  <ul id="bill-name-suggestions" role="listbox" className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
                    {nameSuggestions.map((s) => (
                      <li key={s} role="option" aria-selected={false}>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setName(s);
                            setShowNameSuggest(false);
                          }}
                          className="flex w-full cursor-pointer items-center px-3 py-2 text-left text-sm font-medium hover:bg-surface-2"
                        >
                          {s}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Field>
          <Field label={`Usual amount${currency ? ` (${currency})` : ''}`} hint="You can change it when you pay">
            {(id) => <Input id={id} inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))} />}
          </Field>
          <Field label="Repeats">
            {(id) => (
              <Select id={id} value={frequency} onChange={(e) => setFrequency(e.target.value as Bill['frequency'])}>
                {FREQUENCIES.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Next due">{(id) => <Input id={id} type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} />}</Field>
          <Field label="Tag">
            {(id) => (
              <Select id={id} value={tagId} onChange={(e) => setTagId(e.target.value)}>
                <option value="">No tag</option>
                {(tags.data ?? [])
                  .filter((t) => !t.archived || t.id === tagId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.emoji ? `${t.emoji} ` : ''}
                      {t.name}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
          <Field label="Paid by">
            {(id) => (
              <Select id={id} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethodId | '')}>
                <option value="">Not set</option>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface-2 p-3">
          <Switch checked={remind} onChange={setRemind} label="Remind me before it's due" />
          <span className="text-sm font-medium">Remind me</span>
          {remind && (
            <>
              <Select aria-label="Days before" value={days} onChange={(e) => setDays(e.target.value)} className="h-9 w-auto">
                {[0, 1, 2, 3, 5, 7].map((d) => (
                  <option key={d} value={d}>
                    {d === 0 ? 'on the day' : `${d} day${d > 1 ? 's' : ''} before`}
                  </option>
                ))}
              </Select>
              <span className="text-xs text-muted">at 9:00 AM</span>
            </>
          )}
        </div>
        {bill && (
          <div className="flex items-center gap-3">
            <Switch checked={active} onChange={setActive} label="Bill active" />
            <span className="text-sm">{active ? 'Active' : 'Paused — no reminders'}</span>
          </div>
        )}
        <ErrorNote error={error} />
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}

/** Confirm a bill payment — the amount is editable because many bills vary month to month. */
export function PayBillDialog({ bill, onClose }: { bill: Bill | null; onClose: () => void }) {
  const invalidate = useInvalidate();
  const money = useMoneyFormat();
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (bill) {
      setAmount(String(bill.amount));
      setError(null);
    }
  }, [bill]);
  const pay = async () => {
    if (!bill) return;
    setSaving(true);
    setError(null);
    try {
      await api.post(`/money/bills/${bill.id}/pay`, { amount: toNumber(amount) });
      invalidate(mk.all, ['reminders']);
      toast.success(`Paid ${bill.name} · ${money(toNumber(amount))}`);
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={!!bill}
      onClose={onClose}
      title={bill ? `Pay ${bill.name}` : 'Pay bill'}
      size="sm"
      footer={
        <Button onClick={pay} loading={saving} className="w-full sm:w-auto">
          <Check className="h-4 w-4" /> Mark paid
        </Button>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void pay();
        }}
      >
        <Field label="Amount paid">{(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))} className="h-12 text-lg font-bold" />}</Field>
        <p className="text-sm text-muted">This logs an expense now and moves the next due date forward.</p>
        <ErrorNote error={error} />
      </form>
    </Modal>
  );
}

export function BudgetDialog({ open, onClose, tagId, existing }: { open: boolean; onClose: () => void; tagId: string | null; existing?: Budget | null }) {
  const invalidate = useInvalidate();
  const tags = useTags();
  const currency = useCurrency();
  const [limit, setLimit] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const tag = tags.data?.find((t) => t.id === tagId);
  useEffect(() => {
    if (open) {
      setLimit(existing ? String(existing.monthlyLimit) : '');
      setError(null);
    }
  }, [open, existing]);
  const save = async () => {
    const parsed = BudgetInput.safeParse({ tagId, monthlyLimit: toNumber(limit) });
    if (!parsed.success) return setError(new Error('Enter a monthly limit above 0'));
    setSaving(true);
    try {
      await api.put('/money/budgets', parsed.data);
      invalidate(mk.all);
      toast.success('Budget saved');
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!existing) return;
    setSaving(true);
    try {
      await api.del(`/money/budgets/${existing.id}`);
      invalidate(mk.all);
      toast.success('Budget removed');
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={tagId ? `Monthly budget · ${tag?.name ?? 'tag'}` : 'Overall monthly budget'}
      footer={
        <div className="flex w-full items-center gap-2">
          {existing && (
            <Button variant="ghost" size="sm" onClick={remove} disabled={saving}>
              Remove
            </Button>
          )}
          <span className="flex-1" />
          <Button onClick={save} loading={saving}>
            <Check className="h-4 w-4" /> Save
          </Button>
        </div>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label={`Limit per month${currency ? ` (${currency})` : ''}`}>
          {(id) => <Input id={id} inputMode="decimal" placeholder="e.g. 20000" value={limit} onChange={(e) => setLimit(e.target.value.replace(/[^\d.,]/g, ''))} className="h-12 text-lg font-bold" />}
        </Field>
        <p className="text-sm text-muted">You'll see how much is left and a warning as you get close.</p>
        <ErrorNote error={error} />
      </form>
    </Modal>
  );
}
