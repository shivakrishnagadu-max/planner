/**
 * The complete, closed set of things the assistant can do. Anything the AI (or the rule parser)
 * produces must validate against this schema; free-form actions, SQL or tool names are impossible.
 */
import { z } from 'zod';
import { HHmm, IsoDate, IsoDateTime, PaymentMethod, Priority, RRuleString } from '@lp/shared';

const title = z.string().trim().min(1).max(200);

export const Intent = z.discriminatedUnion('intent', [
  z.object({ intent: z.literal('create_reminder'), title, at: IsoDateTime, rrule: RRuleString.nullable().optional(), priority: Priority.optional() }),
  z.object({
    intent: z.literal('create_event'),
    title,
    startAt: IsoDateTime,
    endAt: IsoDateTime.optional().nullable(),
    allDay: z.boolean().optional(),
    kind: z.enum(['event', 'meeting', 'appointment', 'birthday', 'anniversary']).optional(),
    rrule: RRuleString.nullable().optional(),
  }),
  z.object({ intent: z.literal('create_task'), title, dueAt: IsoDateTime.nullable().optional(), priority: Priority.optional(), estimateMinutes: z.number().int().min(5).max(1440).nullable().optional() }),
  /** Habit stacking: "I want to stretch after evening tea". */
  z.object({
    intent: z.literal('create_habit'),
    name: z.string().trim().min(1).max(120),
    after: z.string().trim().min(1).max(80).nullable().optional(),
    time: HHmm.nullable().optional(),
    dayPeriod: z.enum(['morning', 'day', 'evening']).nullable().optional(),
  }),
  /** Swap a pending task for a 2-minute first step. taskId is filled in by the server, never by the parser. */
  z.object({ intent: z.literal('shrink_task'), task: title, step: z.string().trim().min(1).max(120).nullable().optional(), taskId: z.uuid().nullable().optional() }),
  z.object({ intent: z.literal('log_water'), amountMl: z.number().int().min(10).max(5000) }),
  z.object({ intent: z.literal('log_food'), text: z.string().trim().min(1).max(500), meal: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).nullable().optional(), date: IsoDate }),
  z.object({ intent: z.literal('log_sleep'), bedtime: IsoDateTime, wakeTime: IsoDateTime, quality: z.number().int().min(1).max(5).nullable().optional() }),
  z.object({ intent: z.literal('add_diary_entry'), date: IsoDate, content: z.string().trim().min(1).max(5000), kind: z.enum(['journal', 'gratitude', 'note']).default('journal') }),
  z.object({
    intent: z.literal('log_expense'),
    amount: z.number().positive().max(999_999_999_999),
    description: title,
    spentAt: IsoDateTime.nullable().optional(),
    paymentMethod: PaymentMethod.nullable().optional(),
    /** Existing tag names the user mentioned; never created implicitly. */
    tags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  }),
  z.object({ intent: z.literal('query_spending'), period: z.enum(['today', 'week', 'month', 'last_month', 'year']), tag: z.string().trim().max(40).nullable().optional() }),
  z.object({ intent: z.literal('plan_day'), date: IsoDate }),
  z.object({ intent: z.literal('query_pending_tasks') }),
  z.object({ intent: z.literal('query_water'), date: IsoDate }),
  z.object({ intent: z.literal('query_day'), date: IsoDate }),
  z.object({ intent: z.literal('query_events'), date: IsoDate }),
  z.object({ intent: z.literal('attach_photo'), date: IsoDate }),
  z.object({
    intent: z.literal('save_idea'),
    url: z.string().trim().max(2000).regex(/^https?:\/\//i).nullable().optional(),
    title: z.string().trim().max(200).nullable().optional(),
    note: z.string().trim().max(2000).nullable().optional(),
    tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
    tryOn: IsoDate.nullable().optional(),
  }),
  z.object({ intent: z.literal('query_ideas'), date: IsoDate.nullable().optional() }),
  z.object({ intent: z.literal('clarify'), question: z.string().min(1).max(300) }),
  z.object({ intent: z.literal('unknown') }),
]);
export type Intent = z.infer<typeof Intent>;

/** Keep every intent that is valid: one malformed item must not throw away the rest of what was said. */
export function readAiIntents(raw: unknown): Intent[] {
  const list = (raw as { intents?: unknown } | null)?.intents;
  const items = Array.isArray(list) ? list : raw ? [raw] : []; // tolerate a bare single intent
  const intents: Intent[] = [];
  let lost = false;
  for (const item of items) {
    const r = Intent.safeParse(item);
    if (r.success && r.data.intent !== 'unknown') intents.push(r.data);
    else lost = true;
  }
  if (intents.length && lost) intents.push({ intent: 'clarify', question: 'I couldn’t work out one part of that. Please say that part again.' });
  return intents;
}

export const WRITE_INTENTS = new Set(['create_reminder', 'create_event', 'create_task', 'log_water', 'log_food', 'log_sleep', 'add_diary_entry', 'log_expense', 'save_idea', 'create_habit', 'shrink_task']);
/** Low-risk writes executed immediately (they are shown in the reply and easy to undo). */
export const AUTO_EXECUTE = new Set(['log_water', 'add_diary_entry']);
