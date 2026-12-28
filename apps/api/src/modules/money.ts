/**
 * Money tracker: expenses with user-defined tags, monthly budgets (overall and per tag),
 * recurring bills with optional reminders, monthly insights and CSV export.
 *
 * Tag ids sent by the client are always re-read through RLS before use: foreign keys alone would
 * accept another user's tag id, row-level security would not.
 */
import { z } from 'zod';
import {
  BillInput,
  BillPatch,
  BillPayInput,
  BudgetInput,
  ExpenseInput,
  ExpensePatch,
  ExpenseTagInput,
  ExpenseTagPatch,
  IsoDate,
  ReminderInput,
  YearMonth,
  addDays,
  advanceDue,
  atLocalTime,
  formatMoney,
  localDate,
  monthBounds,
  roundMoney,
  shiftMonth,
  type Bill,
  type Budget,
  type Expense,
  type ExpenseTag,
  type MoneySummary,
  type MoneyTagStat,
  type PaymentMethodId,
} from '@lp/shared';
import { route, uuidParam } from '../core/http';
import { buildUpdate, camel, camelAll, type Db } from '../core/db';
import { badRequest, notFound } from '../core/errors';
import { createReminder } from './reminders';

// ---------- helpers ----------
async function assertOwnTags(db: Db, ids: (string | null | undefined)[]) {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unique.length) return;
  const found = await db.query<{ id: string }>('SELECT id FROM expense_tags WHERE id = ANY($1::uuid[])', [unique]);
  if (found.length !== unique.length) throw badRequest('One of those tags no longer exists');
}

const EXPENSE_SELECT = `
  SELECT e.id, e.amount, e.description, e.note, e.spent_at, to_char(e.spent_date, 'YYYY-MM-DD') AS spent_date,
         e.payment_method, e.bill_id, e.created_at,
         coalesce(json_agg(json_build_object('id', t.id, 'name', t.name, 'color', t.color, 'emoji', t.emoji) ORDER BY t.name)
                  FILTER (WHERE t.id IS NOT NULL), '[]') AS tags
  FROM expenses e
  LEFT JOIN expense_tag_links l ON l.expense_id = e.id
  LEFT JOIN expense_tags t ON t.id = l.tag_id`;

export async function loadExpenses(db: Db, where: string, params: unknown[], tail = 'ORDER BY e.spent_at DESC, e.id DESC'): Promise<Expense[]> {
  return camelAll<Expense>(await db.query(`${EXPENSE_SELECT} ${where} GROUP BY e.id ${tail}`, params));
}

async function oneExpense(db: Db, id: string): Promise<Expense> {
  const e = (await loadExpenses(db, 'WHERE e.id = $1', [id]))[0];
  if (!e) throw notFound('Expense');
  return e;
}

async function setTags(db: Db, userId: string, expenseId: string, tagIds: string[]) {
  await assertOwnTags(db, tagIds);
  await db.query('DELETE FROM expense_tag_links WHERE expense_id = $1', [expenseId]);
  for (const tagId of new Set(tagIds)) {
    await db.query('INSERT INTO expense_tag_links (expense_id, tag_id, user_id) VALUES ($1,$2,$3)', [expenseId, tagId, userId]);
  }
}

/** Shared by the API route, bill payments and the assistant. */
export async function createExpense(db: Db, userId: string, tz: string, input: ExpenseInput, billId: string | null = null): Promise<Expense> {
  await assertOwnTags(db, input.tagIds);
  const spentAt = new Date(input.spentAt);
  if (spentAt.getTime() > Date.now() + 24 * 3600_000) throw badRequest("Expenses can't be in the future");
  const row = await db.one<{ id: string }>(
    `INSERT INTO expenses (user_id, amount, description, note, spent_at, spent_date, payment_method, bill_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [userId, roundMoney(input.amount), input.description, input.note ?? null, spentAt, localDate(spentAt, tz), input.paymentMethod ?? null, billId],
  );
  await setTags(db, userId, row!.id, input.tagIds);
  return oneExpense(db, row!.id);
}

/** Same description, amount and day — almost certainly logged twice. */
export async function findDuplicateExpense(db: Db, description: string, amount: number, date: string) {
  return db.one<{ id: string; description: string }>(
    'SELECT id, description FROM expenses WHERE lower(description) = lower($1) AND amount = $2 AND spent_date = $3 LIMIT 1',
    [description, roundMoney(amount), date],
  );
}

/** Default Money tags, seeded the first time a user opens Money (editable/deletable after). */
export const DEFAULT_EXPENSE_TAGS: { name: string; emoji: string; color: string }[] = [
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

export async function ensureDefaultTags(db: Db, userId: string): Promise<void> {
  const existing = await db.one<{ n: number }>('SELECT count(*)::int AS n FROM expense_tags');
  if (existing && existing.n > 0) return;
  for (const t of DEFAULT_EXPENSE_TAGS) {
    await db.query('INSERT INTO expense_tags (user_id, name, color, emoji) VALUES ($1,$2,$3,$4)', [userId, t.name, t.color, t.emoji]);
  }
}

export async function listTags(db: Db): Promise<ExpenseTag[]> {
  return camelAll<ExpenseTag>(
    await db.query(
      `SELECT t.id, t.name, t.color, t.emoji, t.archived, t.created_at, count(l.expense_id)::int AS usage
       FROM expense_tags t LEFT JOIN expense_tag_links l ON l.tag_id = t.id
       GROUP BY t.id ORDER BY t.archived, count(l.expense_id) DESC, lower(t.name)`,
    ),
  );
}

export async function getCurrency(db: Db): Promise<string | null> {
  return (await db.one<{ currency: string | null }>('SELECT currency FROM user_preferences'))?.currency ?? null;
}

// ---------- tags ----------
route('moneyTagsList', ['GET'], 'money/tags', async (ctx) => ({
  data: await ctx.db(async (db) => {
    await ensureDefaultTags(db, ctx.user.id);
    return listTags(db);
  }),
}));

route('moneyTagsCreate', ['POST'], 'money/tags', async (ctx) => {
  const input = await ctx.body(ExpenseTagInput);
  const data = await ctx.db(async (db) => {
    const row = await db.one<{ id: string }>('INSERT INTO expense_tags (user_id, name, color, emoji) VALUES ($1,$2,$3,$4) RETURNING id', [
      ctx.user.id,
      input.name,
      input.color,
      input.emoji || null,
    ]);
    return (await listTags(db)).find((t) => t.id === row!.id)!;
  });
  return { status: 201, data };
});

route('moneyTagsUpdate', ['PUT'], 'money/tags/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(ExpenseTagPatch);
  const data = await ctx.db(async (db) => {
    const { sql, values } = buildUpdate({ ...input, emoji: input.emoji === '' ? null : input.emoji }, { name: 'name', color: 'color', emoji: 'emoji', archived: 'archived' }, 2);
    if (sql && !(await db.query(`UPDATE expense_tags SET ${sql} WHERE id = $1 RETURNING id`, [id, ...values])).length) throw notFound('Tag');
    const tag = (await listTags(db)).find((t) => t.id === id);
    if (!tag) throw notFound('Tag');
    return tag;
  });
  return { data };
});

/** Deleting a tag untags its expenses (the expenses themselves stay) and removes its budget. */
route('moneyTagsDelete', ['DELETE'], 'money/tags/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM expense_tags WHERE id = $1 RETURNING id', [id])).length) throw notFound('Tag');
  });
});

// ---------- expenses ----------
const ListQuery = z.object({
  from: IsoDate.optional(),
  to: IsoDate.optional(),
  /** A tag id, or "untagged". */
  tag: z.union([z.uuid(), z.literal('untagged')]).optional(),
  method: z.enum(['cash', 'card', 'upi', 'bank', 'wallet', 'other']).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

function expenseFilter(q: z.infer<typeof ListQuery>) {
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (q.from) add('e.spent_date >= ?', q.from);
  if (q.to) add('e.spent_date <= ?', q.to);
  if (q.method) add('e.payment_method = ?', q.method);
  if (q.tag === 'untagged') where.push('NOT EXISTS (SELECT 1 FROM expense_tag_links x WHERE x.expense_id = e.id)');
  else if (q.tag) add('EXISTS (SELECT 1 FROM expense_tag_links x WHERE x.expense_id = e.id AND x.tag_id = ?)', q.tag);
  if (q.q) {
    params.push(`%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    where.push(`(e.description ILIKE $${params.length} OR e.note ILIKE $${params.length})`);
  }
  return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

route('moneyExpensesList', ['GET'], 'money/expenses', async (ctx) => {
  const q = ctx.queryAs(ListQuery);
  const { where, params } = expenseFilter(q);
  return ctx.db(async (db) => {
    const agg = await db.one<{ total: number; sum: number }>(`SELECT count(*)::int AS total, coalesce(sum(e.amount), 0) AS sum FROM expenses e ${where}`, params);
    const n = params.length;
    const data = await loadExpenses(db, where, [...params, q.pageSize, (q.page - 1) * q.pageSize], `ORDER BY e.spent_at DESC, e.id DESC LIMIT $${n + 1} OFFSET $${n + 2}`);
    return { data, meta: { page: q.page, pageSize: q.pageSize, total: agg!.total, sum: roundMoney(agg!.sum) } };
  });
});

route('moneyExpensesCreate', ['POST'], 'money/expenses', async (ctx) => {
  const input = await ctx.body(ExpenseInput);
  const data = await ctx.db((db) => createExpense(db, ctx.user.id, ctx.user.timezone, input));
  return { status: 201, data };
});

route('moneyExpensesUpdate', ['PUT'], 'money/expenses/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(ExpensePatch);
  const data = await ctx.db(async (db) => {
    await oneExpense(db, id);
    const patch: Record<string, unknown> = { ...input };
    if (input.amount !== undefined) patch.amount = roundMoney(input.amount);
    if (input.spentAt) {
      const at = new Date(input.spentAt);
      if (at.getTime() > Date.now() + 24 * 3600_000) throw badRequest("Expenses can't be in the future");
      patch.spentAt = at;
      patch.spentDate = localDate(at, ctx.user.timezone);
    }
    const { sql, values } = buildUpdate(
      patch,
      { amount: 'amount', description: 'description', note: 'note', spentAt: 'spent_at', spentDate: 'spent_date', paymentMethod: 'payment_method' },
      2,
    );
    if (sql) await db.query(`UPDATE expenses SET ${sql} WHERE id = $1`, [id, ...values]);
    if (input.tagIds) await setTags(db, ctx.user.id, id, input.tagIds);
    return oneExpense(db, id);
  });
  return { data };
});

route('moneyExpensesDelete', ['DELETE'], 'money/expenses/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM expenses WHERE id = $1 RETURNING id', [id])).length) throw notFound('Expense');
  });
});

/**
 * Autocomplete for the add form: past descriptions matching what's being typed, with the tags,
 * amount and payment method used last time — so "Milk" can be re-logged in one tap.
 */
route('moneySuggest', ['GET'], 'money/suggest', async (ctx) => {
  const q = z.string().trim().min(1).max(100).parse(ctx.query.get('q') ?? '');
  const like = `${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const data = await ctx.db(async (db) => {
    const rows = await db.query<{ id: string }>(
      `SELECT DISTINCT ON (lower(description)) id FROM expenses
       WHERE description ILIKE $1 OR description ILIKE '% ' || $1
       ORDER BY lower(description), spent_at DESC LIMIT 6`,
      [like],
    );
    if (!rows.length) return [];
    const list = await loadExpenses(db, 'WHERE e.id = ANY($1::uuid[])', [rows.map((r) => r.id)]);
    return list.map((e) => ({ description: e.description, amount: e.amount, paymentMethod: e.paymentMethod, tagIds: e.tags.map((t) => t.id) }));
  });
  return { data };
});

const csvCell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  // Spreadsheet formula injection guard.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

route(
  'moneyExport',
  ['GET'],
  'money/export',
  async (ctx) => {
    const q = ctx.queryAs(ListQuery);
    const { where, params } = expenseFilter(q);
    const { rows, currency } = await ctx.db(async (db) => ({
      rows: await loadExpenses(db, where, params, 'ORDER BY e.spent_at, e.id LIMIT 50000'),
      currency: await getCurrency(db),
    }));
    const tz = ctx.user.timezone;
    const lines = [
      ['Date', 'Time', 'Description', `Amount${currency ? ` (${currency})` : ''}`, 'Tags', 'Payment method', 'Note'].join(','),
      ...rows.map((e) =>
        [
          e.spentDate,
          new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(e.spentAt)),
          e.description,
          e.amount.toFixed(2),
          e.tags.map((t) => t.name).join('; '),
          e.paymentMethod ?? '',
          e.note ?? '',
        ]
          .map(csvCell)
          .join(','),
      ),
    ];
    return {
      raw: {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="expenses${q.from ? `-${q.from}` : ''}${q.to ? `-to-${q.to}` : ''}.csv"`,
          'Cache-Control': 'no-store',
        },
        body: `﻿${lines.join('\r\n')}\r\n`,
      },
    };
  },
  { rateLimit: { limit: 20, windowSec: 300 } },
);

// ---------- budgets ----------
route('moneyBudgetsList', ['GET'], 'money/budgets', async (ctx) => ({
  data: await ctx.db(async (db) => camelAll<Budget>(await db.query('SELECT id, tag_id, monthly_limit FROM budgets ORDER BY tag_id NULLS FIRST'))),
}));

/** Upsert: one overall budget plus at most one per tag. */
route('moneyBudgetsSet', ['PUT'], 'money/budgets', async (ctx) => {
  const input = await ctx.body(BudgetInput);
  const data = await ctx.db(async (db) => {
    await assertOwnTags(db, [input.tagId]);
    const row = await db.one(
      `INSERT INTO budgets (user_id, tag_id, monthly_limit) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, tag_id) DO UPDATE SET monthly_limit = EXCLUDED.monthly_limit
       RETURNING id, tag_id, monthly_limit`,
      [ctx.user.id, input.tagId, roundMoney(input.monthlyLimit)],
    );
    return camel<Budget>(row!);
  });
  return { data };
});

route('moneyBudgetsDelete', ['DELETE'], 'money/budgets/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    if (!(await db.query('DELETE FROM budgets WHERE id = $1 RETURNING id', [id])).length) throw notFound('Budget');
  });
});

// ---------- bills ----------
const BILL_SELECT = `SELECT b.id, b.name, b.amount, b.frequency, to_char(b.next_due, 'YYYY-MM-DD') AS next_due, b.tag_id, b.payment_method,
  b.remind_days_before, b.active, b.anchor_day,
  (SELECT max(e.spent_at) FROM expenses e WHERE e.bill_id = b.id) AS last_paid_at
  FROM bills b`;

export async function loadBills(db: Db, where = '', params: unknown[] = []): Promise<Bill[]> {
  return camelAll<Bill & { anchorDay?: number }>(await db.query(`${BILL_SELECT} ${where} ORDER BY b.active DESC, b.next_due, lower(b.name)`, params)).map(
    ({ anchorDay: _a, ...b }) => b,
  );
}

async function oneBill(db: Db, id: string) {
  const row = await db.one<Record<string, unknown>>(`${BILL_SELECT} WHERE b.id = $1`, [id]);
  if (!row) throw notFound('Bill');
  return camel<Bill & { anchorDay: number }>(row);
}

/** One upcoming reminder per bill, at 09:00 local `remindDaysBefore` days ahead of the due date. */
async function syncBillReminder(db: Db, userId: string, tz: string, billId: string) {
  await db.query('DELETE FROM reminders WHERE bill_id = $1', [billId]);
  const b = await oneBill(db, billId);
  if (!b.active || b.remindDaysBefore == null) return;
  const today = localDate(new Date(), tz);
  let day = addDays(b.nextDue, -b.remindDaysBefore);
  if (day < today) day = today;
  if (day > b.nextDue) return;
  let at = atLocalTime(day, '09:00', tz);
  if (at.getTime() <= Date.now()) {
    // 09:00 already passed today: remind in a minute if it's due today or overdue, else tomorrow 09:00.
    const tomorrow = addDays(today, 1);
    at = tomorrow <= b.nextDue ? atLocalTime(tomorrow, '09:00', tz) : new Date(Date.now() + 60_000);
  }
  const currency = await getCurrency(db);
  const r = await createReminder(
    db,
    userId,
    tz,
    ReminderInput.parse({ title: `Pay ${b.name}`, notes: `${formatMoney(b.amount, currency)} due ${b.nextDue}`, startAt: at.toISOString(), rrule: null, priority: 'high' }),
  );
  await db.query('UPDATE reminders SET bill_id = $2 WHERE id = $1', [r.id, billId]);
}

route('moneyBillsList', ['GET'], 'money/bills', async (ctx) => ({ data: await ctx.db((db) => loadBills(db)) }));

route('moneyBillsCreate', ['POST'], 'money/bills', async (ctx) => {
  const input = await ctx.body(BillInput);
  const data = await ctx.db(async (db) => {
    await assertOwnTags(db, [input.tagId]);
    const row = await db.one<{ id: string }>(
      `INSERT INTO bills (user_id, name, amount, frequency, next_due, anchor_day, tag_id, payment_method, remind_days_before, active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [
        ctx.user.id,
        input.name,
        roundMoney(input.amount),
        input.frequency,
        input.nextDue,
        Number(input.nextDue.slice(8, 10)),
        input.tagId ?? null,
        input.paymentMethod ?? null,
        input.remindDaysBefore ?? null,
        input.active,
      ],
    );
    await syncBillReminder(db, ctx.user.id, ctx.user.timezone, row!.id);
    return (await loadBills(db, 'WHERE b.id = $1', [row!.id]))[0]!;
  });
  return { status: 201, data };
});

route('moneyBillsUpdate', ['PUT'], 'money/bills/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(BillPatch);
  const data = await ctx.db(async (db) => {
    await oneBill(db, id);
    await assertOwnTags(db, [input.tagId]);
    const patch: Record<string, unknown> = { ...input };
    if (input.amount !== undefined) patch.amount = roundMoney(input.amount);
    if (input.nextDue) patch.anchorDay = Number(input.nextDue.slice(8, 10));
    const { sql, values } = buildUpdate(
      patch,
      {
        name: 'name',
        amount: 'amount',
        frequency: 'frequency',
        nextDue: 'next_due',
        anchorDay: 'anchor_day',
        tagId: 'tag_id',
        paymentMethod: 'payment_method',
        remindDaysBefore: 'remind_days_before',
        active: 'active',
      },
      2,
    );
    if (sql) await db.query(`UPDATE bills SET ${sql} WHERE id = $1`, [id, ...values]);
    await syncBillReminder(db, ctx.user.id, ctx.user.timezone, id);
    return (await loadBills(db, 'WHERE b.id = $1', [id]))[0]!;
  });
  return { data };
});

route('moneyBillsDelete', ['DELETE'], 'money/bills/{id}', async (ctx) => {
  const id = uuidParam(ctx);
  await ctx.db(async (db) => {
    // Past payments stay as expenses (bill_id is cleared); the bill's reminder is removed.
    if (!(await db.query('DELETE FROM bills WHERE id = $1 RETURNING id', [id])).length) throw notFound('Bill');
  });
});

/** Record a payment: logs the expense (tagged like the bill) and rolls the due date forward. */
route('moneyBillsPay', ['POST'], 'money/bills/{id}/pay', async (ctx) => {
  const id = uuidParam(ctx);
  const input = await ctx.body(BillPayInput);
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    const b = await oneBill(db, id);
    if (!b.active) throw badRequest('This bill is paused');
    const expense = await createExpense(
      db,
      ctx.user.id,
      tz,
      ExpenseInput.parse({
        amount: input.amount ?? b.amount,
        description: b.name,
        spentAt: input.paidAt ?? new Date().toISOString(),
        paymentMethod: b.paymentMethod,
        tagIds: b.tagId ? [b.tagId] : [],
      }),
      id,
    );
    const next = advanceDue(b.nextDue, b.frequency, b.anchorDay);
    await db.query('UPDATE bills SET next_due = $2 WHERE id = $1', [id, next]);
    await syncBillReminder(db, ctx.user.id, tz, id);
    return { expense, bill: (await loadBills(db, 'WHERE b.id = $1', [id]))[0]! };
  });
  return { data };
});

// ---------- insights ----------
export async function moneySummary(db: Db, month: string, tz: string): Promise<MoneySummary> {
  const today = localDate(new Date(), tz);
  const { first, last, days } = monthBounds(month);
  const isCurrent = today.slice(0, 7) === month;
  if (first > today) throw badRequest("That month hasn't started yet");
  const elapsed = isCurrent ? Number(today.slice(8, 10)) : days;
  const prev = monthBounds(shiftMonth(month, -1));
  const prevToDate = isCurrent ? `${prev.first.slice(0, 8)}${String(Math.min(elapsed, prev.days)).padStart(2, '0')}` : prev.last;

  const sum = async (from: string, to: string) =>
    (await db.one<{ total: number; count: number }>('SELECT coalesce(sum(amount),0) AS total, count(*)::int AS count FROM expenses WHERE spent_date BETWEEN $1 AND $2', [from, to]))!;
  const cur = await sum(first, last);
  const prevFull = await sum(prev.first, prev.last);
  const prevPart = await sum(prev.first, prevToDate);
  const todayTotal = isCurrent ? (await sum(today, today)).total : 0;

  const budgets = camelAll<Budget>(await db.query('SELECT id, tag_id, monthly_limit FROM budgets'));
  const budgetFor = (tagId: string | null) => budgets.find((b) => b.tagId === tagId) ?? null;

  const tagRows = await db.query<{ id: string; name: string; color: string; emoji: string | null; total: number; count: number; prev: number; prev_part: number }>(
    `SELECT t.id, t.name, t.color, t.emoji,
       coalesce(sum(e.amount) FILTER (WHERE e.spent_date BETWEEN $1 AND $2), 0) AS total,
       count(e.id) FILTER (WHERE e.spent_date BETWEEN $1 AND $2)::int AS count,
       coalesce(sum(e.amount) FILTER (WHERE e.spent_date BETWEEN $3 AND $4), 0) AS prev,
       coalesce(sum(e.amount) FILTER (WHERE e.spent_date BETWEEN $3 AND $5), 0) AS prev_part
     FROM expense_tags t
     LEFT JOIN expense_tag_links l ON l.tag_id = t.id
     LEFT JOIN expenses e ON e.id = l.expense_id AND e.spent_date BETWEEN $3 AND $2
     GROUP BY t.id`,
    [first, last, prev.first, prev.last, prevToDate],
  );
  const untagged = (await db.one<{ total: number; count: number; prev: number; prev_part: number }>(
    `SELECT coalesce(sum(amount) FILTER (WHERE spent_date BETWEEN $1 AND $2), 0) AS total,
            count(*) FILTER (WHERE spent_date BETWEEN $1 AND $2)::int AS count,
            coalesce(sum(amount) FILTER (WHERE spent_date BETWEEN $3 AND $4), 0) AS prev,
            coalesce(sum(amount) FILTER (WHERE spent_date BETWEEN $3 AND $5), 0) AS prev_part
     FROM expenses e WHERE spent_date BETWEEN $3 AND $2 AND NOT EXISTS (SELECT 1 FROM expense_tag_links x WHERE x.expense_id = e.id)`,
    [first, last, prev.first, prev.last, prevToDate],
  ))!;
  const byTag: MoneyTagStat[] = tagRows
    .map((t) => ({
      tagId: t.id,
      name: t.name,
      color: t.color,
      emoji: t.emoji,
      total: roundMoney(t.total),
      count: t.count,
      previousTotal: roundMoney(t.prev),
      previousToDate: roundMoney(t.prev_part),
      budget: budgetFor(t.id)?.monthlyLimit ?? null,
    }))
    .filter((t) => t.total > 0 || t.budget !== null)
    .sort((a, b) => b.total - a.total);
  if (untagged.total > 0)
    byTag.push({ tagId: null, name: 'Untagged', color: '#94a3b8', emoji: null, total: roundMoney(untagged.total), count: untagged.count, previousTotal: roundMoney(untagged.prev), previousToDate: roundMoney(untagged.prev_part), budget: null });

  const dayRows = await db.query<{ d: string; total: number }>(
    "SELECT to_char(spent_date, 'YYYY-MM-DD') AS d, sum(amount) AS total FROM expenses WHERE spent_date BETWEEN $1 AND $2 GROUP BY spent_date",
    [first, last],
  );
  const dayMap = new Map(dayRows.map((r) => [r.d, roundMoney(r.total)]));
  const byDay = Array.from({ length: elapsed }, (_, i) => {
    const date = addDays(first, i);
    return { date, total: dayMap.get(date) ?? 0 };
  });

  const methodRows = await db.query<{ method: PaymentMethodId | 'unspecified'; total: number }>(
    "SELECT coalesce(payment_method, 'unspecified') AS method, sum(amount) AS total FROM expenses WHERE spent_date BETWEEN $1 AND $2 GROUP BY 1 ORDER BY 2 DESC",
    [first, last],
  );

  const firstOf6 = monthBounds(shiftMonth(month, -5)).first;
  const monthRows = await db.query<{ m: string; total: number }>(
    "SELECT to_char(spent_date, 'YYYY-MM') AS m, sum(amount) AS total FROM expenses WHERE spent_date BETWEEN $1 AND $2 GROUP BY 1",
    [firstOf6, last],
  );
  const months = Array.from({ length: 6 }, (_, i) => {
    const m = shiftMonth(month, i - 5);
    return { month: m, total: roundMoney(monthRows.find((r) => r.m === m)?.total ?? 0) };
  });

  // Projection: extrapolate day-to-day spending only; bills are known amounts on known dates, so add
  // what was paid plus what's still due before month end instead of extrapolating a one-off rent.
  let projected: number | null = null;
  if (isCurrent && elapsed >= 3) {
    const billPaid = (await db.one<{ total: number }>('SELECT coalesce(sum(amount),0) AS total FROM expenses WHERE bill_id IS NOT NULL AND spent_date BETWEEN $1 AND $2', [first, last]))!.total;
    const stillDue = (await db.one<{ total: number }>('SELECT coalesce(sum(amount),0) AS total FROM bills WHERE active AND next_due > $1 AND next_due <= $2', [today, last]))!.total;
    projected = roundMoney(((cur.total - billPaid) / elapsed) * days + billPaid + stillDue);
  }

  const overall = budgetFor(null);
  const billsPaid = (await db.one<{ n: number }>('SELECT count(*)::int AS n FROM expenses WHERE bill_id IS NOT NULL AND spent_date BETWEEN $1 AND $2', [first, last]))!.n;
  const billsOverdue = isCurrent
    ? (await db.one<{ n: number }>('SELECT count(*)::int AS n FROM bills WHERE active AND next_due < $1', [today]))!.n
    : 0;
  return {
    billsPaid,
    billsOverdue,
    month,
    currency: await getCurrency(db),
    isCurrentMonth: isCurrent,
    total: roundMoney(cur.total),
    count: cur.count,
    previousToDate: roundMoney(prevPart.total),
    previousTotal: roundMoney(prevFull.total),
    dailyAverage: roundMoney(cur.total / Math.max(1, elapsed)),
    projected,
    today: roundMoney(todayTotal),
    byTag,
    byDay,
    byPaymentMethod: methodRows.map((r) => ({ method: r.method, total: roundMoney(r.total) })),
    months,
    largest: await loadExpenses(db, 'WHERE e.spent_date BETWEEN $1 AND $2', [first, last], 'ORDER BY e.amount DESC, e.spent_at DESC LIMIT 5'),
    overallBudget: overall ? { id: overall.id, limit: overall.monthlyLimit, spent: roundMoney(cur.total) } : null,
    upcomingBills: await loadBills(db, 'WHERE b.active AND b.next_due <= $1', [addDays(today, 30)]),
  };
}

route('moneySummary', ['GET'], 'money/summary', async (ctx) => {
  const month = YearMonth.parse(ctx.query.get('month') ?? localDate(new Date(), ctx.user.timezone).slice(0, 7));
  return { data: await ctx.db((db) => moneySummary(db, month, ctx.user.timezone)) };
});
