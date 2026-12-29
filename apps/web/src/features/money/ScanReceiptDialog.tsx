import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Image as ImageIcon, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { ExpenseInput, type AiUsageSummary, type ConsentRecord, type PaymentMethodId, type ReceiptScan } from '@lp/shared';
import { api, ApiError } from '@/lib/api';
import { fromLocalInput, useTimeZone, useToday } from '@/lib/dates';
import { qk, useInvalidate, useMe } from '@/hooks/useMe';
import { Button, ErrorNote, Field, Input, Modal, Select } from '@/components/ui';
import { TagPicker } from './ExpenseDialog';
import { PAYMENT_METHODS, mk, useCurrency } from './moneyMeta';
import { shrinkPicture } from './receiptImage';

const USAGE = ['billing', 'ai-usage'] as const;
type Step = 'pick' | 'consent' | 'reading' | 'check' | 'problem';
interface Form {
  amount: string;
  description: string;
  date: string;
  method: PaymentMethodId | '';
  tagIds: string[];
}

const optionClass =
  'flex w-full cursor-pointer items-center gap-4 rounded-2xl border border-border bg-surface p-4 text-left transition hover:border-primary focus-visible:border-primary';

/**
 * Scan a receipt: choose a picture → (first time) allow it → read → check → save. Nothing is saved
 * before the last step, and the picture never leaves this dialog except to be read once.
 */
export function ScanReceiptDialog({ open, shared, onClose, onAddByHand }: { open: boolean; shared: Blob | null; onClose: () => void; onAddByHand: () => void }) {
  const tz = useTimeZone();
  const today = useToday();
  const currency = useCurrency();
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  const me = useMe().data;
  const allowed = me?.consents?.some((c) => c.purpose === 'receipt_scan' && c.granted) ?? false;
  const usage = useQuery({ queryKey: USAGE, queryFn: () => api.get<AiUsageSummary>('/billing/ai-usage'), enabled: open });
  const scans = usage.data?.scans;

  const [step, setStep] = useState<Step>('pick');
  const [picture, setPicture] = useState<Blob | null>(null);
  const [preview, setPreview] = useState('');
  const [found, setFound] = useState<ReceiptScan | null>(null);
  const [f, setF] = useState<Form>({ amount: '', description: '', date: '', method: '', tagIds: [] });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  // Closing or cancelling makes an answer that is still on its way count for nothing.
  const run = useRef(0);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  useEffect(() => {
    run.current++;
    setStep('pick');
    setPicture(null);
    setFound(null);
    setError(null);
    setBusy(false);
    if (open && shared) choose(shared);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shared]);

  useEffect(() => {
    if (!picture) return setPreview('');
    const url = URL.createObjectURL(picture);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [picture]);

  const read = async (file: Blob) => {
    const mine = ++run.current;
    setStep('reading');
    setError(null);
    try {
      const form = new FormData();
      form.append('file', await shrinkPicture(file), 'receipt.jpg');
      const scan = await api.upload<ReceiptScan>('/money/receipt', form);
      if (mine !== run.current) return;
      setFound(scan);
      setF({
        amount: scan.amount === null ? '' : scan.amount.toFixed(2),
        description: scan.merchant ?? '',
        date: scan.date ?? today,
        method: scan.paymentMethod ?? '',
        tagIds: scan.tags?.ids ?? [],
      });
      setStep('check');
    } catch (e) {
      if (mine !== run.current) return;
      const code = e instanceof ApiError ? e.code : '';
      if (code === 'SCAN_CONSENT') {
        qc.invalidateQueries({ queryKey: qk.me });
        setStep('consent');
      } else if (code === 'SCAN_LIMIT') {
        toast.info('No receipt scans left this month', { description: 'You can still add the expense by hand.' });
        onAddByHand();
      } else {
        setError(e);
        setStep('problem');
      }
    } finally {
      qc.invalidateQueries({ queryKey: USAGE });
    }
  };

  function choose(file: Blob | undefined) {
    if (!file) return;
    setPicture(file);
    if (allowed) void read(file);
    else setStep('consent');
  }

  const allow = async () => {
    setBusy(true);
    setError(null);
    try {
      const consents = await api.put<ConsentRecord[]>('/me/consents', { consents: { receipt_scan: true }, source: 'settings' });
      qc.setQueryData(['me', 'consents'], consents);
      qc.invalidateQueries({ queryKey: qk.me });
      if (picture) await read(picture);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const again = () => {
    run.current++;
    setPicture(null);
    setFound(null);
    setError(null);
    setStep('pick');
  };

  const wrongPicture = error instanceof ApiError && (error.code === 'NOT_A_RECEIPT' || error.status === 400);

  const amount = Number(f.amount.replace(/,/g, ''));
  const parsed = ExpenseInput.safeParse({
    amount,
    description: f.description,
    note: null,
    spentAt: !f.date || f.date === today ? new Date().toISOString() : fromLocalInput(`${f.date}T12:00`, tz),
    paymentMethod: f.method || null,
    tagIds: f.tagIds,
  });
  const badDate = !f.date || f.date > today;
  const canSave = parsed.success && !badDate;
  const badAmount = !parsed.success && parsed.error.issues.some((i) => i.path[0] === 'amount');

  const save = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!parsed.success || badDate || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.post('/money/expenses', parsed.data);
      invalidate(mk.all);
      toast.success('Expense saved', { description: 'Dayvune did not keep the picture.' });
      onClose();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((s) => ({ ...s, [k]: v }));
  const thumb = preview && <img src={preview} alt="The receipt you chose" className="h-28 w-24 shrink-0 rounded-xl border border-border bg-surface object-cover object-top" />;
  const byHand = <Button variant="outline" onClick={onAddByHand}>Add by hand</Button>;

  const title = { pick: 'Scan a receipt', consent: 'Before the first scan', reading: 'Reading your receipt', check: 'Check this expense', problem: 'That didn’t work' }[step];
  const footer = {
    pick: scans?.left === 0 ? byHand : undefined,
    consent: (
      <>
        <Button variant="outline" onClick={onClose}>Not now</Button>
        <Button onClick={allow} loading={busy}>Allow and read</Button>
      </>
    ),
    reading: <Button variant="outline" onClick={onClose}>Cancel</Button>,
    check: (
      <>
        <Button variant="outline" onClick={found?.amount === null && !found.otherCurrency ? again : onClose}>{found?.amount === null && !found.otherCurrency ? 'Try another photo' : 'Cancel'}</Button>
        <Button onClick={() => save()} loading={busy} disabled={!canSave}>Save</Button>
      </>
    ),
    problem: (
      <>
        {byHand}
        {wrongPicture || !picture ? <Button onClick={again}>Try another photo</Button> : <Button onClick={() => read(picture)}>Try again</Button>}
      </>
    ),
  }[step];

  return (
    <Modal open={open} onClose={onClose} title={title} size="sm" footer={footer}>
      {step === 'pick' && (
        <div className="space-y-3">
          {scans?.left === 0 ? (
            <p className="text-sm">
              {scans.limit === 0 ? 'Receipt scanning is not part of your plan right now.' : 'You have no receipt scans left this month.'} You can still add expenses by hand.
            </p>
          ) : (
            <>
              <button type="button" className={optionClass} onClick={() => camera.current?.click()}>
                <Camera className="h-6 w-6 shrink-0 text-primary" aria-hidden />
                <span>
                  <span className="block font-bold">Take a photo</span>
                  <span className="text-sm text-muted">Lay it flat, with the total showing</span>
                </span>
              </button>
              <button type="button" className={optionClass} onClick={() => gallery.current?.click()}>
                <ImageIcon className="h-6 w-6 shrink-0 text-primary" aria-hidden />
                <span>
                  <span className="block font-bold">Choose a picture</span>
                  <span className="text-sm text-muted">A screenshot or a photo you already have</span>
                </span>
              </button>
              {scans && (
                <p className="text-sm text-muted">
                  {scans.left} receipt {scans.left === 1 ? 'scan' : 'scans'} left this month. Each one uses 1 AI request.
                </p>
              )}
            </>
          )}
          {[camera, gallery].map((ref, i) => (
            <input
              key={i}
              ref={ref}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture={i === 0 ? 'environment' : undefined}
              className="hidden"
              aria-label={i === 0 ? 'Receipt photo' : 'Receipt picture'}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                choose(file);
              }}
            />
          ))}
        </div>
      )}

      {step === 'consent' && (
        <div className="space-y-3 text-sm leading-6">
          <ShieldCheck className="h-8 w-8 text-primary" aria-hidden />
          <p className="text-base font-semibold">Dayvune uses AI (Azure OpenAI) to read your picture.</p>
          <p>Receipts can show names, phone numbers or card digits. Cover anything you don’t want read.</p>
          <p>Dayvune does not keep the picture, only what you save. You can turn this off in Settings.</p>
          <ErrorNote error={error} />
        </div>
      )}

      {step === 'reading' && (
        <div className="grid place-items-center gap-4 py-4 text-center" role="status">
          {preview && <img src={preview} alt="" className="max-h-56 rounded-2xl border border-border object-contain motion-safe:animate-pulse" />}
          <div>
            <p className="font-display text-xl font-extrabold">Reading your receipt…</p>
            <p className="text-sm text-muted">This takes a few seconds</p>
          </div>
        </div>
      )}

      {step === 'problem' && (
        <div className="flex items-start gap-4">
          {thumb}
          <p className="text-sm leading-6">
            {error instanceof Error ? error.message : 'The receipt could not be read.'}
            {wrongPicture && ' Use a clear picture with the shop name and total showing.'}
          </p>
        </div>
      )}

      {step === 'check' && found && (
        <form className="space-y-4" onSubmit={save}>
          <div className="flex items-start gap-4">
            {thumb}
            <div className="text-sm leading-6">
              <p className="text-base font-bold">{found.otherCurrency ? `This receipt is in ${found.otherCurrency}` : found.amount === null ? 'I couldn’t read the total' : 'Here’s what I read'}</p>
              <p className="text-muted">
                {found.otherCurrency ? `Type the amount in ${currency}.` : found.amount === null ? 'Type it in, or take a clearer photo.' : 'Change anything that looks wrong.'}
              </p>
              {found.duplicate && <p className="font-semibold">You already saved an expense like this for that day.</p>}
            </div>
          </div>
          <Field label={`Amount${currency ? ` (${currency})` : ''}`} error={badAmount ? (f.amount ? 'Enter an amount above 0, like 250 or 250.50' : 'Please fill this in') : undefined}>
            {(id) => <Input id={id} inputMode="decimal" autoComplete="off" placeholder="0.00" value={f.amount} onChange={(e) => set('amount', e.target.value.replace(/[^\d.,]/g, ''))} className="h-12 text-lg font-bold" />}
          </Field>
          <Field label="What for?" error={f.description.trim() ? undefined : 'Please fill this in'}>
            {(id) => <Input id={id} value={f.description} maxLength={200} autoComplete="off" onChange={(e) => set('description', e.target.value)} />}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date" error={badDate ? 'Pick today or earlier' : undefined} hint={!found.date && f.date === today ? 'Not clear, so I put today' : undefined}>
              {(id) => <Input id={id} type="date" max={today} value={f.date} onChange={(e) => set('date', e.target.value)} />}
            </Field>
            <Field label="Paid by">
              {(id) => (
                <Select id={id} value={f.method} onChange={(e) => set('method', e.target.value as Form['method'])}>
                  <option value="">Not set</option>
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <div>
            <p className="mb-1.5 text-sm font-semibold">
              Tags {found.tags && <span className="font-normal text-muted">({found.tags.how === 'previous' ? 'same as last time' : 'suggested'})</span>}
            </p>
            <TagPicker value={f.tagIds} onChange={(ids) => set('tagIds', ids)} />
          </div>
          <ErrorNote error={error} />
          <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
        </form>
      )}
    </Modal>
  );
}
