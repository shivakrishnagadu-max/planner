import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BellRing,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  PiggyBank,
  Plus,
  Receipt,
  ScanLine,
  Search,
  Tags as TagsIcon,
  Trash2,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { CURRENCIES, ExpenseTagPatch, guessCurrency, monthBounds, shiftMonth, type Bill, type Expense, type ExpenseTag, type MoneySummary } from '@lp/shared';
import { api, qs } from '@/lib/api';
import { fmtDate, fmtTime, useTimeZone, useToday } from '@/lib/dates';
import { useInvalidate, useMe, useUpdatePreferences } from '@/hooks/useMe';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorNote, Field, Input, Modal, PageHeader, ProgressBar, Select, Skeleton, Switch, Tabs } from '@/components/ui';
import { BarChart } from '@/features/health/charts';
import { useDebounced } from '@/features/memories/useDebounced';
import { cn } from '@/lib/cn';
import { ExpenseDialog, NewTagForm, TagChip } from './ExpenseDialog';
import { ScanReceiptDialog } from './ScanReceiptDialog';
import { takeSharedPicture } from './receiptImage';
import { BillDialog, BudgetDialog, PayBillDialog } from './BillDialogs';
import { MoneyJar, SmallWins, TagBubbles } from './MoneyVisuals';
import { EmojiPicker } from './EmojiPicker';
import {
  FREQUENCIES,
  PAYMENT_METHODS,
  TAG_COLORS,
  methodLabel,
  mk,
  monthLabel,
  useBills,
  useBudgets,
  useCurrency,
  useMoneyFormat,
  useMoneySummary,
  useTags,
} from './moneyMeta';

type Tab = 'overview' | 'expenses' | 'bills' | 'tags';
const TABS: { value: Tab; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'expenses', label: 'Expenses' },
  { value: 'bills', label: 'Bills' },
  { value: 'tags', label: 'Tags & budgets' },
];

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

function dueText(today: string, due: string) {
  const d = daysBetween(today, due);
  if (d < 0) return { text: d === -1 ? 'Was due yesterday' : `Was due ${-d} days ago`, tone: 'warning' as const };
  if (d === 0) return { text: 'Due today', tone: 'warning' as const };
  if (d === 1) return { text: 'Due tomorrow', tone: 'warning' as const };
  if (d <= 7) return { text: `Due in ${d} days`, tone: 'primary' as const };
  return { text: `Due ${fmtDate(due, { day: 'numeric', month: 'short' })}`, tone: 'default' as const };
}

/** Rough monthly cost of a recurring bill. */
const monthlyEquivalent = (b: Bill) => (b.frequency === 'weekly' ? (b.amount * 52) / 12 : b.frequency === 'quarterly' ? b.amount / 3 : b.frequency === 'yearly' ? b.amount / 12 : b.amount);

// ---------- currency setup ----------
function CurrencySetup() {
  const tz = useTimeZone();
  const update = useUpdatePreferences();
  const [code, setCode] = useState(guessCurrency(tz));
  const options = useMemo(() => [...new Set([code, ...CURRENCIES])], [code]);
  return (
    <Card className="flex flex-col gap-3 border-primary/40 bg-primary-soft/40 p-5 sm:flex-row sm:items-center">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary text-on-primary">
        <Wallet className="h-6 w-6" />
      </span>
      <div className="flex-1">
        <p className="font-display text-lg font-bold">Which currency do you spend in?</p>
        <p className="text-sm text-muted">Used to show every amount. You can change it later in Settings.</p>
      </div>
      <div className="flex gap-2">
        <Select aria-label="Currency" value={code} onChange={(e) => setCode(e.target.value)} className="w-28">
          {options.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
        <Button onClick={() => update.mutate({ currency: code }, { onSuccess: () => toast.success(`Currency set to ${code}`), onError: (e) => toast.error((e as Error).message) })} loading={update.isPending}>
          Use {code}
        </Button>
      </div>
    </Card>
  );
}

// ---------- charts ----------
function Change({ now, before, invert = true }: { now: number; before: number; invert?: boolean }) {
  if (before <= 0) return null;
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return <span className="text-xs text-muted">same as last month</span>;
  const up = pct > 0;
  const good = invert ? !up : up;
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-xs font-semibold', good ? 'text-success' : 'text-danger')}>
      {up ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
      {Math.abs(pct)}% vs last month
    </span>
  );
}

/** Plain-language observations computed from the user's own numbers — nothing invented. */
function insights(s: MoneySummary, money: (n: number) => string): { icon: string; text: string; tone?: 'warning' | 'success' }[] {
  const out: { icon: string; text: string; tone?: 'warning' | 'success' }[] = [];
  if (!s.count) return out;
  if (s.isCurrentMonth && s.previousToDate > 0) {
    const diff = s.total - s.previousToDate;
    const pct = Math.round((Math.abs(diff) / s.previousToDate) * 100);
    if (pct >= 5)
      out.push(
        diff > 0
          ? { icon: '📈', text: `You've spent ${money(diff)} (${pct}%) more than by this day last month.`, tone: 'warning' }
          : { icon: '📉', text: `You've spent ${money(-diff)} (${pct}%) less than by this day last month. Nice!`, tone: 'success' },
      );
  }
  const tagged = s.byTag.filter((t) => t.tagId);
  const top = tagged[0];
  if (top && s.total > 0) out.push({ icon: '🏷️', text: `${top.emoji ?? ''} ${top.name} is your biggest tag — ${money(top.total)}, ${Math.round((top.total / s.total) * 100)}% of the month.`.trim() });
  for (const t of tagged) {
    if (t.budget && t.total > t.budget) out.push({ icon: '⚠️', text: `${t.name} is over its budget by ${money(t.total - t.budget)}.`, tone: 'warning' });
    else if (t.budget && s.isCurrentMonth && t.total >= t.budget * 0.8) out.push({ icon: '🟠', text: `${t.name} has used ${Math.round((t.total / t.budget) * 100)}% of its budget.`, tone: 'warning' });
  }
  if (s.overallBudget && s.projected && s.projected > s.overallBudget.limit && s.total <= s.overallBudget.limit)
    out.push({ icon: '🧭', text: `At this pace you'll reach about ${money(s.projected)} — ${money(s.projected - s.overallBudget.limit)} over your monthly budget.`, tone: 'warning' });
  const untagged = s.byTag.find((t) => !t.tagId);
  if (untagged && untagged.count >= 3) out.push({ icon: '🧹', text: `${untagged.count} expenses this month have no tag — tag them to see where the money goes.` });
  const biggestDay = [...s.byDay].sort((a, b) => b.total - a.total)[0];
  if (biggestDay && biggestDay.total > s.dailyAverage * 2.5 && s.byDay.length > 3) out.push({ icon: '📅', text: `Your biggest day was ${fmtDate(biggestDay.date, { weekday: 'short', day: 'numeric', month: 'short' })} at ${money(biggestDay.total)}.` });
  return out.slice(0, 5);
}

// ---------- overview ----------
function Overview({ month, onPay, onAddBill, onBudget, onOpenTag }: { month: string; onPay: (b: Bill) => void; onAddBill: () => void; onBudget: (tagId: string | null) => void; onOpenTag: (tagId: string | null) => void }) {
  const summary = useMoneySummary(month);
  const money = useMoneyFormat();
  const today = useToday();
  const [more, setMore] = useState(false);
  if (summary.isLoading) return <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-48" />)}</div>;
  if (summary.error) return <ErrorNote error={summary.error} />;
  const s = summary.data!;
  const tagged = s.byTag.filter((t) => t.total > 0);
  const notes = insights(s, (n) => money(n));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <MoneyJar s={s} month={month} onBudget={() => onBudget(null)} footer={<Change now={s.total} before={s.isCurrentMonth ? s.previousToDate : s.previousTotal} />} />
        <Card className="p-4">
          <SmallWins s={s} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Where it went" icon={<TagsIcon className="h-5 w-5" />} subtitle="Bigger bubble, more spent · tap to see" />
          {tagged.length ? (
            <>
              <TagBubbles byTag={s.byTag} onOpen={onOpenTag} />
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {tagged.map((t) => {
                  const pct = t.budget ? t.total / t.budget : null;
                  return (
                    <li key={t.tagId ?? 'untagged'}>
                      <button
                        type="button"
                        onClick={() => onOpenTag(t.tagId)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-xs transition hover:border-primary"
                      >
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: t.color }} aria-hidden />
                        <span className="font-medium">
                          {t.emoji ? `${t.emoji} ` : ''}
                          {t.name}
                        </span>
                        <span className="font-bold">{money(t.total, true)}</span>
                        {pct !== null && <span className={cn(pct > 1 ? 'font-semibold text-danger' : 'text-muted')}>{pct > 1 ? 'over' : `of ${money(t.budget!, true)}`}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-[11px] text-muted">A ring around a bubble shows its budget. An expense with two tags counts in both.</p>
            </>
          ) : (
            <p className="text-sm text-muted">No spending recorded in {monthLabel(month)} — your bubbles appear with the first expense.</p>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Bills coming up"
            icon={<CalendarClock className="h-5 w-5" />}
            action={
              <Button size="sm" variant="ghost" onClick={onAddBill}>
                <Plus className="h-4 w-4" /> Bill
              </Button>
            }
          />
          {s.upcomingBills.length ? (
            <ul className="divide-y divide-border">
              {s.upcomingBills.map((b) => {
                const d = dueText(today, b.nextDue);
                return (
                  <li key={b.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{b.name}</p>
                      <Badge tone={d.tone} className="mt-0.5">
                        {d.text}
                      </Badge>
                    </div>
                    <span className="text-sm font-bold">{money(b.amount)}</span>
                    <Button size="sm" variant="outline" onClick={() => onPay(b)}>
                      Pay
                    </Button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nothing due in the next 30 days. Add rent, EMIs and subscriptions to get reminded before they're due.</p>
          )}
        </Card>
      </div>

      <div className="text-center">
        <Button variant="ghost" size="sm" onClick={() => setMore((m) => !m)} aria-expanded={more}>
          {more ? 'Less' : 'More — daily pace, trends, insights'}
        </Button>
      </div>

      {more && (
      <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{s.isCurrentMonth ? 'Today' : 'Last month'}</p>
          <p className="mt-1 font-display text-2xl font-bold">{money(s.isCurrentMonth ? s.today : s.previousTotal)}</p>
          <p className="mt-1 text-xs text-muted">Daily average {money(s.dailyAverage)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{s.projected !== null ? 'At this pace' : 'Last month total'}</p>
          <p className="mt-1 font-display text-2xl font-bold">{money(s.projected ?? s.previousTotal)}</p>
          <p className="mt-1 text-xs text-muted">{s.projected !== null ? 'estimated for the full month' : monthLabel(shiftMonth(month, -1))}</p>
        </Card>
      </div>

      {notes.length > 0 && (
        <Card className="p-4">
          <ul className="space-y-1.5">
            {notes.map((n) => (
              <li key={n.text} className={cn('flex gap-2 text-sm', n.tone === 'warning' && 'text-warning', n.tone === 'success' && 'text-success')}>
                <span aria-hidden>{n.icon}</span>
                <span className={cn(!n.tone && 'text-text')}>{n.text}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Day by day" icon={<Receipt className="h-5 w-5" />} />
          <div>
            <BarChart
              ariaLabel={`Daily spending in ${monthLabel(month)}`}
              bars={s.byDay.map((d) => ({ key: d.date, label: String(Number(d.date.slice(8))), value: d.total, title: `${fmtDate(d.date, { day: 'numeric', month: 'short' })}: ${money(d.total)}`, color: d.date === today ? 'var(--accent)' : undefined }))}
              goal={s.dailyAverage || undefined}
              goalLabel={`avg ${money(s.dailyAverage, true)}`}
              labelEvery={s.byDay.length > 16 ? 5 : 1}
              height={150}
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Last 6 months" icon={<Wallet className="h-5 w-5" />} />
          <div>
            <BarChart
              ariaLabel="Monthly spending, last 6 months"
              bars={s.months.map((m) => ({ key: m.month, label: monthLabel(m.month, { month: 'short' }), value: m.total, title: `${monthLabel(m.month)}: ${money(m.total)}`, color: m.month === month ? 'var(--primary)' : 'var(--c2)' }))}
              goal={s.overallBudget?.limit}
              goalLabel={s.overallBudget ? 'budget' : undefined}
              height={150}
            />
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Biggest expenses" />
          {s.largest.length ? (
            <ul className="divide-y divide-border">
              {s.largest.map((e) => (
                <li key={e.id} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{e.description}</p>
                    <p className="text-xs text-muted">{fmtDate(e.spentDate, { day: 'numeric', month: 'short' })}</p>
                  </div>
                  <span className="text-sm font-bold">{money(e.amount)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nothing yet.</p>
          )}
        </Card>
        <Card>
          <CardHeader title="How you paid" />
          {s.byPaymentMethod.length ? (
            <ul className="space-y-2.5">
              {s.byPaymentMethod.map((m) => (
                <li key={m.method}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span>{m.method === 'unspecified' ? 'Not set' : methodLabel(m.method)}</span>
                    <span className="font-semibold">{money(m.total)}</span>
                  </div>
                  <ProgressBar value={s.total ? m.total / s.total : 0} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nothing yet.</p>
          )}
        </Card>
      </div>
      </>
      )}
    </div>
  );
}

// ---------- expenses ----------
function ExpensesTab({ month, onEdit, initialTag, initialQ }: { month: string; onEdit: (e: Expense) => void; initialTag: string; initialQ: string }) {
  const tz = useTimeZone();
  const money = useMoneyFormat();
  const tags = useTags();
  const { first, last } = monthBounds(month);
  const [from, setFrom] = useState(first);
  const [to, setTo] = useState(last);
  const [tag, setTag] = useState(initialTag);
  const [method, setMethod] = useState('');
  const [q, setQ] = useState(initialQ);
  const dq = useDebounced(q.trim(), 300);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setFrom(first);
    setTo(last);
  }, [first, last]);
  useEffect(() => setTag(initialTag), [initialTag]);
  useEffect(() => setQ(initialQ), [initialQ]);

  const params = { from, to, tag, method, q: dq };
  const list = useInfiniteQuery({
    queryKey: mk.expenses(params),
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api.getEnvelope<Expense[]>(`/money/expenses${qs({ ...params, page: pageParam, pageSize: 50 })}`),
    getNextPageParam: (lastPage, pages) => (pages.length * 50 < (lastPage.meta?.total ?? 0) ? pages.length + 1 : undefined),
  });
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  const meta = list.data?.pages[0]?.meta as { total?: number; sum?: number } | undefined;
  const groups = useMemo(() => {
    const m = new Map<string, Expense[]>();
    for (const e of rows) m.set(e.spentDate, [...(m.get(e.spentDate) ?? []), e]);
    return [...m.entries()];
  }, [rows]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await api.blob(`/money/export${qs(params)}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `expenses-${from}-to-${to}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input aria-label="Search expenses" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
        </div>
        <Select aria-label="Filter by tag" value={tag} onChange={(e) => setTag(e.target.value)}>
          <option value="">All tags</option>
          <option value="untagged">Untagged</option>
          {(tags.data ?? []).map((t) => (
            <option key={t.id} value={t.id}>
              {t.emoji ? `${t.emoji} ` : ''}
              {t.name}
            </option>
          ))}
        </Select>
        <Select aria-label="Filter by payment method" value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="">Any payment</option>
          {PAYMENT_METHODS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </Select>
        <Input type="date" aria-label="From date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" aria-label="To date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm">
          <span className="font-bold">{meta?.total ?? 0}</span> expense{meta?.total === 1 ? '' : 's'} · <span className="font-bold">{money(meta?.sum ?? 0)}</span>
        </p>
        <span className="flex-1" />
        <Button size="sm" variant="outline" onClick={exportCsv} loading={exporting} disabled={!meta?.total}>
          <Download className="h-4 w-4" /> Export CSV
        </Button>
      </div>

      {list.isLoading ? (
        <Skeleton className="h-64" />
      ) : list.error ? (
        <ErrorNote error={list.error} />
      ) : !rows.length ? (
        <EmptyState icon={<Receipt className="h-8 w-8" />} title="No expenses here" text={dq || tag || method ? 'Try clearing the filters.' : 'Add what you spend and it shows up here, grouped by day.'} />
      ) : (
        <div className="space-y-4">
          {groups.map(([date, items]) => (
            <section key={date} aria-label={fmtDate(date)}>
              <div className="mb-1.5 flex items-baseline justify-between px-1">
                <h3 className="text-sm font-bold">{fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}</h3>
                <span className="text-xs font-semibold text-muted">{money(items.reduce((s, e) => s + e.amount, 0))}</span>
              </div>
              <Card className="divide-y divide-border p-0">
                {items.map((e) => (
                  <button key={e.id} type="button" onClick={() => onEdit(e)} className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left hover:bg-surface-2">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-base" style={{ background: e.tags[0] ? `${e.tags[0].color}26` : 'var(--surface-2)' }} aria-hidden>
                      {e.tags[0]?.emoji ?? '💸'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{e.description}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1">
                        {e.tags.map((t) => (
                          <TagChip key={t.id} tag={t} size="sm" />
                        ))}
                        <span className="text-[11px] text-muted">
                          {fmtTime(e.spentAt, tz)}
                          {e.paymentMethod ? ` · ${methodLabel(e.paymentMethod)}` : ''}
                          {e.billId ? ' · bill' : ''}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-bold">{money(e.amount)}</span>
                  </button>
                ))}
              </Card>
            </section>
          ))}
          {list.hasNextPage && (
            <div className="text-center">
              <Button variant="outline" onClick={() => list.fetchNextPage()} loading={list.isFetchingNextPage}>
                Load more
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- bills ----------
function BillsTab({ onAdd, onEdit, onPay }: { onAdd: () => void; onEdit: (b: Bill) => void; onPay: (b: Bill) => void }) {
  const bills = useBills();
  const money = useMoneyFormat();
  const today = useToday();
  const tags = useTags();
  if (bills.isLoading) return <Skeleton className="h-48" />;
  if (bills.error) return <ErrorNote error={bills.error} />;
  const list = bills.data ?? [];
  const active = list.filter((b) => b.active);
  const fixed = active.reduce((s, b) => s + monthlyEquivalent(b), 0);
  if (!list.length)
    return (
      <EmptyState
        icon={<CalendarClock className="h-8 w-8" />}
        title="No bills yet"
        text="Add rent, EMIs, electricity, school fees and subscriptions. You'll get a reminder before each is due, and paying one logs the expense for you."
        action={
          <Button onClick={onAdd}>
            <Plus className="h-4 w-4" /> Add a bill
          </Button>
        }
      />
    );
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-4 p-4">
        <div className="flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Fixed costs</p>
          <p className="font-display text-2xl font-bold">
            ≈ {money(fixed)} <span className="text-sm font-medium text-muted">/ month</span>
          </p>
          <p className="text-xs text-muted">
            {active.length} active bill{active.length === 1 ? '' : 's'} · {money(fixed * 12)} a year
          </p>
        </div>
        <Button onClick={onAdd}>
          <Plus className="h-4 w-4" /> Add bill
        </Button>
      </Card>
      <ul className="grid gap-3 md:grid-cols-2">
        {list.map((b) => {
          const d = dueText(today, b.nextDue);
          const tag = tags.data?.find((t) => t.id === b.tagId);
          return (
            <li key={b.id}>
              <Card className={cn('flex items-start gap-3 p-4', !b.active && 'opacity-60')}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{b.name}</p>
                    {tag && <TagChip tag={tag} size="sm" />}
                    {!b.active && <Badge>Paused</Badge>}
                  </div>
                  <p className="mt-0.5 text-lg font-bold">
                    {money(b.amount)} <span className="text-xs font-medium text-muted">{FREQUENCIES.find((f) => f.id === b.frequency)?.label.toLowerCase()}</span>
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                    {b.active && <Badge tone={d.tone}>{d.text}</Badge>}
                    {b.remindDaysBefore !== null && b.active && (
                      <span className="inline-flex items-center gap-1">
                        <BellRing className="h-3 w-3" /> {b.remindDaysBefore === 0 ? 'reminder on the day' : `reminder ${b.remindDaysBefore}d before`}
                      </span>
                    )}
                    {b.lastPaidAt && <span>last paid {fmtDate(b.lastPaidAt.slice(0, 10), { day: 'numeric', month: 'short' })}</span>}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Button size="iconSm" variant="ghost" aria-label={`Edit ${b.name}`} onClick={() => onEdit(b)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  {b.active && (
                    <Button size="sm" onClick={() => onPay(b)}>
                      Pay
                    </Button>
                  )}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------- tags ----------
function TagEditDialog({ tag, onClose }: { tag: ExpenseTag | null; onClose: () => void }) {
  const invalidate = useInvalidate();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('');
  const [color, setColor] = useState(TAG_COLORS[0]!);
  const [archived, setArchived] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    if (!tag) return;
    setName(tag.name);
    setEmoji(tag.emoji ?? '');
    setColor(tag.color);
    setArchived(tag.archived);
    setError(null);
    setConfirmDelete(false);
  }, [tag]);
  if (!tag) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;
  const save = async () => {
    const parsed = ExpenseTagPatch.safeParse({ name, emoji: emoji || null, color, archived });
    if (!parsed.success) return setError(new Error(parsed.error.issues[0]?.message ?? 'Check the tag'));
    setSaving(true);
    try {
      await api.put(`/money/tags/${tag.id}`, parsed.data);
      invalidate(mk.all);
      toast.success('Tag saved');
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    setSaving(true);
    try {
      await api.del(`/money/tags/${tag.id}`);
      invalidate(mk.all);
      toast.success(`Deleted “${tag.name}” — its expenses are kept, just untagged`);
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Edit tag"
      footer={
        <div className="flex w-full items-center gap-2">
          {confirmDelete ? (
            <Button variant="danger" size="sm" onClick={remove} loading={saving}>
              Delete tag{tag.usage ? ` (untags ${tag.usage})` : ''}
            </Button>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)} aria-label="Delete tag">
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          <span className="flex-1" />
          <Button onClick={save} loading={saving}>
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex gap-2">
          <div>
            <p className="mb-1.5 text-sm font-semibold">Emoji</p>
            <EmojiPicker value={emoji} name={name} onChange={setEmoji} />
          </div>
          <Field label="Name" className="flex-1">
            {(id) => <Input id={id} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />}
          </Field>
        </div>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tag colour">
          {TAG_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={color === c}
              aria-label={`Colour ${c}`}
              onClick={() => setColor(c)}
              className={cn('h-7 w-7 cursor-pointer rounded-full ring-offset-2 ring-offset-[var(--bg)]', color === c && 'ring-2 ring-[var(--text)]')}
              style={{ background: c }}
            />
          ))}
        </div>
        <div className="flex items-center gap-3">
          <Switch checked={archived} onChange={setArchived} label="Archive tag" />
          <span className="text-sm">{archived ? 'Archived — hidden when adding expenses' : 'Shown when adding expenses'}</span>
        </div>
        <ErrorNote error={error} />
      </div>
    </Modal>
  );
}

function BudgetBar({ spent, limit, color }: { spent: number; limit: number; color?: string }) {
  const money = useMoneyFormat();
  const pct = spent / limit;
  return (
    <>
      <ProgressBar value={Math.min(1, pct)} color={pct > 1 ? 'var(--danger)' : pct > 0.8 ? 'var(--warning)' : (color ?? 'var(--success)')} className="mt-1.5" />
      <p className={cn('mt-1 text-[11px]', pct > 1 ? 'font-semibold text-danger' : 'text-muted')}>
        {pct > 1 ? `${money(spent - limit)} over budget` : `${money(limit - spent)} left this month`}
      </p>
    </>
  );
}

/** Tags and their budgets in one place: tap a tag to edit it, set a monthly budget on any of them. */
function TagsTab({ month, onBudget }: { month: string; onBudget: (tagId: string | null) => void }) {
  const tags = useTags();
  const budgets = useBudgets();
  const summary = useMoneySummary(month);
  const money = useMoneyFormat();
  const [editing, setEditing] = useState<ExpenseTag | null>(null);
  const [adding, setAdding] = useState(false);
  if (tags.isLoading || budgets.isLoading) return <Skeleton className="h-48" />;
  const s = summary.data;
  const list = tags.data ?? [];
  const budgetFor = (tagId: string | null) => budgets.data?.find((b) => b.tagId === tagId);
  const spentFor = (tagId: string) => s?.byTag.find((t) => t.tagId === tagId)?.total ?? 0;
  const overall = budgetFor(null);
  const total = s?.total ?? 0;
  return (
    <div className="space-y-4">
      <Card className="flex items-center gap-3 p-4">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
          <PiggyBank className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="font-semibold">Monthly budget</span>
            <span className="shrink-0 text-xs text-muted">{overall ? `${money(total)} of ${money(overall.monthlyLimit)}` : 'not set'}</span>
          </div>
          {overall ? <BudgetBar spent={total} limit={overall.monthlyLimit} /> : <p className="text-[11px] text-muted">Set one and it becomes your money jar.</p>}
        </div>
        <Button size="sm" variant={overall ? 'ghost' : 'outline'} onClick={() => onBudget(null)}>
          {overall ? 'Edit' : 'Set budget'}
        </Button>
      </Card>

      <Card>
        <CardHeader
          title="Tags"
          icon={<TagsIcon className="h-5 w-5" />}
          subtitle="Tap a tag to edit it"
          action={
            !adding && (
              <Button size="sm" onClick={() => setAdding(true)}>
                <Plus className="h-4 w-4" /> New tag
              </Button>
            )
          }
        />
        {adding && (
          <div className="mb-3">
            <NewTagForm
              onCancel={() => setAdding(false)}
              onCreated={(t) => {
                toast.success(`Created “${t.name}”`);
                setAdding(false);
              }}
            />
          </div>
        )}
        {list.length ? (
          <ul className="divide-y divide-border">
            {list.map((t) => {
              const budget = budgetFor(t.id);
              const spent = spentFor(t.id);
              return (
                <li key={t.id} className={cn('flex items-center gap-3 py-3', t.archived && 'opacity-60')}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setEditing(t)} aria-label={`Edit tag ${t.name}`} className="inline-flex min-w-0 cursor-pointer items-center gap-1.5">
                        <TagChip tag={t} />
                        <Pencil className="h-3 w-3 shrink-0 text-muted" />
                      </button>
                      {t.archived && <Badge>Archived</Badge>}
                      <span className="ml-auto shrink-0 text-xs text-muted">
                        {money(spent)}
                        {budget ? ` of ${money(budget.monthlyLimit)}` : ''}
                      </span>
                    </div>
                    {budget && <BudgetBar spent={spent} limit={budget.monthlyLimit} color={t.color} />}
                  </div>
                  {!t.archived && (
                    <Button size="sm" variant={budget ? 'ghost' : 'outline'} onClick={() => onBudget(t.id)} aria-label={`${budget ? 'Edit' : 'Set'} ${t.name} budget`}>
                      {budget ? 'Edit' : 'Set budget'}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          !adding && <p className="text-sm text-muted">No tags yet — add one to group your spending (Food, Kids, Bills…).</p>
        )}
      </Card>
      <TagEditDialog tag={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

// ---------- page ----------
export default function MoneyPage() {
  const today = useToday();
  const currency = useCurrency();
  const [params, setParams] = useSearchParams();
  const rawTab = params.get('tab') === 'budgets' ? 'tags' : params.get('tab'); // old link
  const tab = (TABS.some((t) => t.value === rawTab) ? rawTab : 'overview') as Tab;
  const [month, setMonth] = useState(today.slice(0, 7));
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const canScan = useMe().data?.capabilities.ai ?? false;
  const [scanOpen, setScanOpen] = useState(false);
  const [sharedPicture, setSharedPicture] = useState<Blob | null>(null);
  const [billOpen, setBillOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [paying, setPaying] = useState<Bill | null>(null);
  const [budgetTag, setBudgetTag] = useState<string | null | undefined>(undefined);
  const budgets = useBudgets();
  const thisMonth = today.slice(0, 7);

  const setTab = (t: Tab, extra: Record<string, string> = {}) => setParams({ tab: t, ...extra }, { replace: true });

  useEffect(() => {
    if (params.get('add') === '1') {
      setExpenseOpen(true);
      params.delete('add');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  // A picture shared from another app (Android). Wait for the profile: it says whether scanning works.
  const scanParam = params.get('scan');
  const ready = useMe().isSuccess;
  const taking = useRef(false);
  useEffect(() => {
    if (!scanParam || !ready || taking.current) return;
    taking.current = true; // the picture can be taken only once
    params.delete('scan');
    setParams(params, { replace: true });
    void (scanParam === 'shared' ? takeSharedPicture() : Promise.resolve(null)).then((picture) => {
      taking.current = false;
      if (!canScan) return toast.info('Receipt scanning is not available right now', { description: 'You can add the expense by hand.' });
      if (!picture) toast.error('The shared picture did not arrive', { description: 'Choose it here instead.' });
      setSharedPicture(picture);
      setScanOpen(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanParam, ready]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Money"
        icon={<Wallet className="h-6 w-6" />}
        subtitle="Track what you spend, tag it your way, and stay ahead of bills"
        actions={
          <>
            <Button
              onClick={() => {
                setEditing(null);
                setExpenseOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add expense
            </Button>
            {canScan && (
              <Button variant="outline" onClick={() => setScanOpen(true)}>
                <ScanLine className="h-4 w-4" /> Scan receipt
              </Button>
            )}
          </>
        }
      />

      {!currency && <CurrencySetup />}

      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={tab} onChange={(t) => setTab(t)} options={TABS} className="scroll-thin max-w-full overflow-x-auto" />
        {(tab === 'overview' || tab === 'expenses' || tab === 'tags') && (
          <div className="ml-auto flex items-center gap-1">
            <Button size="iconSm" variant="ghost" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-32 text-center text-sm font-semibold">{monthLabel(month)}</span>
            <Button size="iconSm" variant="ghost" aria-label="Next month" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      {tab === 'overview' && (
        <Overview
          month={month}
          onPay={setPaying}
          onAddBill={() => {
            setEditingBill(null);
            setBillOpen(true);
          }}
          onBudget={(tagId) => setBudgetTag(tagId)}
          onOpenTag={(tagId) => setTab('expenses', { tag: tagId ?? 'untagged' })}
        />
      )}
      {tab === 'expenses' && (
        <ExpensesTab
          month={month}
          initialTag={params.get('tag') ?? ''}
          initialQ={params.get('q') ?? ''}
          onEdit={(e) => {
            setEditing(e);
            setExpenseOpen(true);
          }}
        />
      )}
      {tab === 'bills' && (
        <BillsTab
          onAdd={() => {
            setEditingBill(null);
            setBillOpen(true);
          }}
          onEdit={(b) => {
            setEditingBill(b);
            setBillOpen(true);
          }}
          onPay={setPaying}
        />
      )}
      {tab === 'tags' && <TagsTab month={month} onBudget={(tagId) => setBudgetTag(tagId)} />}

      {month < thisMonth && tab !== 'bills' && (
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <AlertTriangle className="h-3.5 w-3.5" /> Viewing {monthLabel(month)}.{' '}
          <button className="cursor-pointer font-semibold text-primary" onClick={() => setMonth(thisMonth)}>
            Back to this month
          </button>
        </p>
      )}

      <ScanReceiptDialog
        open={scanOpen}
        shared={sharedPicture}
        onClose={() => {
          setScanOpen(false);
          setSharedPicture(null);
        }}
        onAddByHand={() => {
          setScanOpen(false);
          setSharedPicture(null);
          setEditing(null);
          setExpenseOpen(true);
        }}
      />
      <ExpenseDialog open={expenseOpen} onClose={() => setExpenseOpen(false)} expense={editing} />
      <BillDialog open={billOpen} onClose={() => setBillOpen(false)} bill={editingBill} />
      <PayBillDialog bill={paying} onClose={() => setPaying(null)} />
      <BudgetDialog open={budgetTag !== undefined} onClose={() => setBudgetTag(undefined)} tagId={budgetTag ?? null} existing={budgets.data?.find((b) => b.tagId === (budgetTag ?? null))} />
    </div>
  );
}
