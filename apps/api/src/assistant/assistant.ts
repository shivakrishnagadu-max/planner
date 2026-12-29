/**
 * AI voice/text assistant.
 *
 *   text ──► intent extraction (Azure OpenAI, else rule parser) ──► Zod validation ──►
 *     query   → answered from the database
 *     write   → preview + duplicate check → signed action token → user confirms → executed via
 *               the same domain services the UI uses (never raw SQL, never AI-generated SQL)
 *     clarify → follow-up question; the client resends the original text plus the answer
 */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import {
  AssistantCommandInput,
  ExpenseInput,
  IsoDate,
  formatMoney,
  monthBounds,
  shiftMonth,
  PlanDayApplyInput,
  PlanDayInput,
  ReminderInput,
  TaskInput,
  CalendarEventInput,
  DAY_PERIOD_LABEL,
  HabitInput,
  completeCue,
  cueLabel,
  tinySteps,
  toRoutine,
  SavedItemInput,
  SleepInput,
  shortLink,
  addDays,
  atLocalTime,
  dayRangeUtc,
  describeRule,
  localDate,
  localTime,
  planDay,
  validatePlan,
  type AssistantResponse,
  type PlanProposal,
  type Task,
  STARTER_FOODS,
  matchFood,
  parseItem,
  servingsFor,
  splitFoods,
} from '@lp/shared';
import { route } from '../core/http';
import { camelAll, type Db } from '../core/db';
import { config } from '../core/config';
import { badRequest, conflict } from '../core/errors';
import { aiConfigured, chatJson } from '../core/ai';
import { validateAiTextOutput } from '../core/aiGuardrails';
import { Intent, AUTO_EXECUTE, WRITE_INTENTS, readAiIntents } from './intents';
import { parseCommands } from './rules';
import { computeNextFire, createReminder, findDuplicateReminder } from '../modules/reminders';
import { createTask, findDuplicateTask, pendingTasks, shrinkTask, trackRollover } from '../modules/tasks';
import { createHabit, findDuplicateHabit } from '../modules/habits';
import { createEvent, eventOccurrences, findDuplicateEvent, findEventConflicts } from '../modules/calendar';
import { logSleep, logWater, waterDay } from '../modules/health';
import { addDiaryEntry, loadDay } from '../modules/diary';
import { createExpense, findDuplicateExpense, getCurrency } from '../modules/money';
import { getPreferences } from '../modules/me';
import { ideasFor, openIdeas, saveItem } from '../modules/saved';

// ---------- formatting ----------
function fmt(iso: string, tz: string, withDate = true) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    ...(withDate ? { weekday: 'short', day: 'numeric', month: 'short' } : {}),
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}
const fmtDate = (date: string) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));

// ---------- signed action tokens ----------
const MAX_BATCH = 10;
/** u = user, n = nonce, e = expiry, i = intents to run, p = date to open in Plan My Day afterwards. */
const ActionPayload = z.object({ u: z.string(), n: z.string(), e: z.number(), i: z.array(Intent).min(1).max(MAX_BATCH), p: IsoDate.optional() });
function sign(payload: z.infer<typeof ActionPayload>): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = createHmac('sha256', config.actionSecret!).update(body).digest('base64url');
  return `${body}.${mac}`;
}
function verifyToken(token: string, userId: string): z.infer<typeof ActionPayload> {
  const [body, mac] = token.split('.');
  if (!body || !mac) throw badRequest('Invalid action');
  const expected = createHmac('sha256', config.actionSecret!).update(body).digest();
  const given = Buffer.from(mac, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw badRequest('Invalid action');
  const payload = ActionPayload.parse(JSON.parse(Buffer.from(body, 'base64url').toString()));
  if (payload.u !== userId) throw badRequest('Invalid action');
  if (payload.e < Date.now()) throw badRequest('This confirmation expired — please ask again');
  return payload;
}

// ---------- intent extraction ----------
const AI_SYSTEM = (nowLocal: string, tz: string) => `You convert a user's request for a personal planner app into JSON: {"intents":[intent, ...]}.
Use one intent per distinct thing the user asked for, in the order they said them (at most ${MAX_BATCH}). A list of to-dos
("tomorrow I have to learn AI, play with my kid and work on the planner") is one create_task per item — never merge items into one title.
If they also ask to plan or schedule that day ("…plan it"), add {"intent":"plan_day","date":...} as the last intent.
Current local date-time: ${nowLocal} (IANA time zone ${tz}). Output timestamps as ISO-8601 with the correct UTC offset for that zone.
Allowed intents (exact field names):
- {"intent":"create_reminder","title":str,"at":iso,"rrule":RRULE|null}
- {"intent":"create_event","title":str,"startAt":iso,"endAt":iso,"kind":"event|meeting|appointment|birthday|anniversary","allDay":bool,"rrule":RRULE|null}
- {"intent":"create_task","title":str,"dueAt":iso|null,"priority":"low|medium|high|urgent","estimateMinutes":int|null}
- {"intent":"create_habit","name":str,"after":str|null,"time":"HH:mm"|null,"dayPeriod":"morning|day|evening"|null}
    ← a habit attached to a daily routine ("I want to stretch after evening tea" → name "Stretch", after "evening tea") or a new habit they want to build. Not for one-off to-dos, and not when they say "remind me".
- {"intent":"shrink_task","task":str,"step":str}   ← an existing task feels too big ("make the report smaller"); task = their words for it, step = a concrete first step doable in 2 minutes, at most 9 words
- {"intent":"log_water","amountMl":int}
- {"intent":"log_food","text":str,"meal":"breakfast|lunch|dinner|snack"|null,"date":"YYYY-MM-DD"}   ← food already eaten ("I ate 2 chapatis", "I had a cup of rice"); text is just the food words
- {"intent":"log_sleep","bedtime":iso,"wakeTime":iso,"quality":1-5|null}
- {"intent":"add_diary_entry","date":"YYYY-MM-DD","content":str,"kind":"journal|gratitude|note"}
- {"intent":"log_expense","amount":number,"description":str,"spentAt":iso|null,"paymentMethod":"cash|card|upi|bank|wallet|other"|null,"tags":[str]}
    ← only for money already spent ("I spent 250 on groceries", "paid 1200 for electricity"). "tags" only when the user names them.
- {"intent":"query_spending","period":"today|week|month|last_month|year","tag":str|null}   ← "how much did I spend on food this month?"
- {"intent":"plan_day","date":"YYYY-MM-DD"}
- {"intent":"query_pending_tasks"} | {"intent":"query_water","date":"YYYY-MM-DD"} | {"intent":"query_day","date":"YYYY-MM-DD"} | {"intent":"query_events","date":"YYYY-MM-DD"}
- {"intent":"attach_photo","date":"YYYY-MM-DD"}
- {"intent":"save_idea","url":str|null,"title":str|null,"note":str|null,"tags":[str],"tryOn":"YYYY-MM-DD"|null}
    ← save a link (Instagram, YouTube, a blog…) or an idea to try later. "note" is the user's own words without the link; tryOn only when they name a day.
- {"intent":"query_ideas","date":"YYYY-MM-DD"|null}   ← "what did I save to try?", "any ideas for the weekend?"
- {"intent":"clarify","question":str}   ← use when a date, time, AM/PM or quantity is missing or ambiguous. Never guess.
- {"intent":"unknown"}
RRULE is an RFC 5545 rule body without DTSTART, e.g. "FREQ=DAILY", "FREQ=WEEKLY;BYDAY=SU", "FREQ=HOURLY;INTERVAL=2", "FREQ=YEARLY".
Birthdays/anniversaries without a time: use 09:00 and FREQ=YEARLY. "Glasses" or "cups" of water are ambiguous → clarify.
Titles are short and do not include the date/time words.
The request is often dictated: expect missing punctuation, filler words and run-on sentences that mix different kinds of requests.
Cover every request in it and never drop one. If one part is unclear, still return the clear ones, plus a clarify that names the unclear part.
Respond with JSON only.`;

interface Extracted {
  intents: Intent[];
  planDate?: string;
  parser: 'ai' | 'rules';
}

/** A trailing plan_day after write intents means "save these, then plan that day". */
function splitPlan(intents: Intent[]): { intents: Intent[]; planDate?: string } {
  const plan = intents.find((i) => i.intent === 'plan_day');
  const rest = intents.filter((i) => i.intent !== 'plan_day');
  if (plan && plan.intent === 'plan_day' && rest.some((i) => WRITE_INTENTS.has(i.intent))) return { intents: rest, planDate: plan.date };
  return { intents };
}

async function extractIntents(userId: string, text: string, now: Date, tz: string): Promise<Extracted> {
  if (aiConfigured()) {
    const nowLocal = `${localDate(now, tz)}T${localTime(now, tz)} (${new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long' }).format(now)})`;
    const raw = await chatJson(AI_SYSTEM(nowLocal, tz), text, { userId, feature: 'assistant', maxTokens: 1200 });
    const intents = readAiIntents(raw);
    if (intents.length) return { ...splitPlan(intents), parser: 'ai' };
  }
  return { ...parseCommands(text, { now, timeZone: tz }), parser: 'rules' };
}

// ---------- money helpers ----------
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Tags for a spoken expense: tags the user named (only existing ones — never created implicitly),
 * else the tags used last time for the same description, else tags whose name appears in it.
 */
async function resolveExpenseTags(db: Db, description: string, named: string[] | undefined) {
  const all = await db.query<{ id: string; name: string }>('SELECT id, name FROM expense_tags WHERE NOT archived');
  if (named?.length) {
    const ids: string[] = [];
    const names: string[] = [];
    const unknown: string[] = [];
    for (const n of named) {
      const t = all.find((x) => x.name.toLowerCase() === n.toLowerCase());
      if (t) {
        ids.push(t.id);
        names.push(t.name);
      } else unknown.push(n);
    }
    return { ids, names, unknown, how: 'named' as const };
  }
  const prev = await db.query<{ id: string; name: string }>(
    `SELECT t.id, t.name FROM expense_tag_links l JOIN expense_tags t ON t.id = l.tag_id
     WHERE l.expense_id = (SELECT id FROM expenses WHERE lower(description) = lower($1) ORDER BY spent_at DESC LIMIT 1) AND NOT t.archived`,
    [description],
  );
  if (prev.length) return { ids: prev.map((t) => t.id), names: prev.map((t) => t.name), unknown: [], how: 'previous' as const };
  const d = description.toLowerCase();
  const ALIASES: Record<string, string[]> = {
    travel: ['cab', 'taxi', 'auto', 'bus', 'train', 'flight', 'petrol', 'fuel', 'metro', 'uber', 'ola'],
    food: ['lunch', 'dinner', 'breakfast', 'restaurant', 'cafe', 'coffee', 'snack', 'pizza', 'biryani'],
    groceries: ['vegetables', 'fruits', 'milk', 'supermarket', 'kirana'],
    bills: ['electricity', 'rent', 'internet', 'wifi', 'recharge', 'water bill', 'phone'],
    health: ['medicine', 'doctor', 'pharmacy', 'hospital', 'dentist'],
    fun: ['movie', 'cinema', 'game', 'concert', 'netflix', 'spotify'],
  };
  const hits = all.filter((t) => {
    if ((ALIASES[t.name.toLowerCase()] ?? []).some((a) => new RegExp(`\\b${escapeRe(a)}\\b`).test(d))) return true;
    const n = t.name.toLowerCase();
    const stem = n.replace(/(ies|es|s)$/, '');
    return new RegExp(`\\b${escapeRe(n)}\\b`).test(d) || (stem.length >= 3 && new RegExp(`\\b${escapeRe(stem)}`).test(d));
  });
  return { ids: hits.map((t) => t.id), names: hits.map((t) => t.name), unknown: [], how: 'matched' as const };
}

const METHOD_LABEL: Record<string, string> = { cash: 'Cash', card: 'Card', upi: 'UPI', bank: 'Bank transfer', wallet: 'Wallet', other: 'Other' };
const money = (n: number, currency: string | null) => (currency ? formatMoney(n, currency) : n.toFixed(2));

// ---------- habits & tiny steps ----------
type HabitIntent = Extract<Intent, { intent: 'create_habit' }>;
const habitCue = (i: HabitIntent) =>
  completeCue(i.after ? { cueType: 'routine', anchorRoutine: toRoutine(i.after), dayPeriod: i.dayPeriod } : i.time ? { cueType: 'time', cueTime: i.time, dayPeriod: i.dayPeriod } : { cueType: 'anytime', dayPeriod: i.dayPeriod });

/** Pin "make the report smaller" to one pending task and one step, so what is confirmed is what is saved. */
async function resolveShrink(db: Db, intent: Intent): Promise<Intent> {
  if (intent.intent !== 'shrink_task') return intent;
  const rows = await db.query<{ id: string; title: string; full: string }>(
    `SELECT id, title, coalesce(original_title, title) AS full FROM tasks
     WHERE status = 'pending' AND (strpos(lower(title), lower($1)) > 0 OR strpos(lower(coalesce(original_title, '')), lower($1)) > 0)
     ORDER BY (lower(coalesce(original_title, title)) = lower($1)) DESC, coalesce(scheduled_start, due_at) NULLS LAST, created_at LIMIT 4`,
    [intent.task],
  );
  const hit = rows[0];
  if (!hit) return { intent: 'clarify', question: `I couldn’t find a pending task like “${intent.task.slice(0, 80)}”. Which task should I make smaller?` };
  if (rows.length > 1 && hit.full.toLowerCase() !== intent.task.toLowerCase())
    return { intent: 'clarify', question: `Which one: ${rows.slice(0, 3).map((r) => `“${r.full.slice(0, 60)}”`).join(', ')}? Please say “shrink” and its full name.` };
  return { ...intent, task: hit.full, taskId: hit.id, step: intent.step ?? tinySteps(hit.full)[0] };
}

// ---------- previews & duplicate checks ----------
interface Preview {
  title: string;
  fields: { label: string; value: string }[];
  warnings: string[];
}

async function preview(db: Db, intent: Intent, tz: string): Promise<Preview> {
  switch (intent.intent) {
    case 'create_reminder': {
      const at = new Date(intent.at);
      const next = computeNextFire(at, intent.rrule, tz);
      const warnings: string[] = [];
      if (!next) throw badRequest('That time has already passed — try a future time.');
      const dup = await findDuplicateReminder(db, intent.title, next);
      if (dup) warnings.push(`You already have a reminder “${dup.title}” at this time.`);
      return {
        title: 'Create reminder',
        fields: [
          { label: 'Reminder', value: intent.title },
          { label: 'When', value: fmt(next.toISOString(), tz) },
          { label: 'Repeats', value: describeRule(intent.rrule) },
        ],
        warnings,
      };
    }
    case 'create_event': {
      const endAt = intent.endAt ?? new Date(new Date(intent.startAt).getTime() + 3600_000).toISOString();
      const warnings: string[] = [];
      const dup = await findDuplicateEvent(db, intent.title, intent.startAt);
      if (dup) warnings.push(`“${dup.title}” is already on your calendar at this time.`);
      if (!intent.allDay) {
        const conflicts = await findEventConflicts(db, tz, { startAt: intent.startAt, endAt, rrule: intent.rrule });
        for (const c of conflicts.slice(0, 3)) warnings.push(`Overlaps “${c.title}” (${fmt(c.start, tz)}).`);
      }
      return {
        title: 'Add to calendar',
        fields: [
          { label: 'Event', value: intent.title },
          { label: 'Starts', value: fmt(intent.startAt, tz) },
          { label: 'Ends', value: fmt(endAt, tz) },
          { label: 'Repeats', value: describeRule(intent.rrule) },
        ],
        warnings,
      };
    }
    case 'create_task': {
      const dup = await findDuplicateTask(db, intent.title);
      return {
        title: 'Add task',
        fields: [
          { label: 'Task', value: intent.title },
          { label: 'Due', value: intent.dueAt ? fmt(intent.dueAt, tz) : 'No due date' },
          { label: 'Priority', value: intent.priority ?? 'medium' },
        ],
        warnings: dup ? [`You already have a pending task “${dup.title}”.`] : [],
      };
    }
    case 'create_habit': {
      const cue = habitCue(intent);
      const dup = await findDuplicateHabit(db, intent.name);
      return {
        title: 'New habit',
        fields: [
          { label: 'Cue', value: cueLabel(cue) ?? 'Any time' },
          { label: 'Habit', value: intent.name },
          { label: 'Day period', value: cue.dayPeriod ? DAY_PERIOD_LABEL[cue.dayPeriod] : 'Any time' },
        ],
        warnings: dup ? [`You already have a habit “${dup.name}”.`] : [],
      };
    }
    case 'shrink_task':
      return { title: 'Make it smaller', fields: [{ label: 'Full task', value: intent.task }, { label: '2-min step', value: intent.step ?? '' }], warnings: [] };
    case 'log_sleep': {
      const mins = Math.round((Date.parse(intent.wakeTime) - Date.parse(intent.bedtime)) / 60_000);
      return {
        title: 'Log sleep',
        fields: [
          { label: 'Bedtime', value: fmt(intent.bedtime, tz) },
          { label: 'Woke up', value: fmt(intent.wakeTime, tz) },
          { label: 'Duration', value: `${Math.floor(mins / 60)}h ${mins % 60}m` },
        ],
        warnings: [],
      };
    }
    case 'log_expense': {
      const currency = await getCurrency(db);
      const tags = await resolveExpenseTags(db, intent.description, intent.tags);
      const when = intent.spentAt ?? new Date().toISOString();
      const warnings: string[] = [];
      if (!currency) warnings.push('Pick your currency on the Money page so amounts show correctly.');
      if (tags.unknown.length) warnings.push(`No tag called ${tags.unknown.map((t) => `“${t}”`).join(', ')} — create it on the Money page first, or save without it.`);
      const dup = await findDuplicateExpense(db, intent.description, intent.amount, localDate(new Date(when), tz));
      if (dup) warnings.push(`You already logged “${dup.description}” for this amount on that day.`);
      return {
        title: 'Log expense',
        fields: [
          { label: 'For', value: intent.description },
          { label: 'Amount', value: money(intent.amount, currency) },
          { label: 'Tags', value: tags.names.length ? `${tags.names.join(', ')}${tags.how === 'previous' ? ' (as last time)' : ''}` : 'None' },
          { label: 'When', value: fmt(when, tz) },
          ...(intent.paymentMethod ? [{ label: 'Paid by', value: METHOD_LABEL[intent.paymentMethod]! }] : []),
        ],
        warnings,
      };
    }
    case 'log_water':
      return { title: 'Log water', fields: [{ label: 'Amount', value: `${intent.amountMl} ml` }], warnings: [] };
    case 'log_food':
      return { title: 'Log food', fields: [{ label: 'Food', value: intent.text }, ...(intent.meal ? [{ label: 'Meal', value: intent.meal }] : []), { label: 'Day', value: fmtDate(intent.date) }], warnings: [] };
    case 'add_diary_entry':
      return { title: 'Add to diary', fields: [{ label: 'Day', value: fmtDate(intent.date) }, { label: 'Entry', value: intent.content }], warnings: [] };
    case 'save_idea':
      return {
        title: 'Save to try',
        fields: [
          ...(intent.url ? [{ label: 'Link', value: shortLink(intent.url) }] : []),
          ...(intent.title ? [{ label: 'Title', value: intent.title }] : []),
          ...(intent.note ? [{ label: 'Note', value: intent.note }] : []),
          { label: 'Try on', value: intent.tryOn ? fmtDate(intent.tryOn) : 'Any day' },
          ...(intent.tags?.length ? [{ label: 'Tags', value: intent.tags.join(', ') }] : []),
        ],
        warnings: [],
      };
    default:
      return { title: '', fields: [], warnings: [] };
  }
}

// ---------- execution (validated, via domain services) ----------
async function execute(db: Db, userId: string, tz: string, intent: Intent): Promise<{ message: string; ref?: string; navigateTo?: string }> {
  switch (intent.intent) {
    case 'create_habit': {
      const cue = habitCue(intent);
      const h = await createHabit(db, userId, tz, HabitInput.parse({ name: intent.name, icon: '🌱', color: '#a855f7', ...cue }));
      return { message: `Stacked: ${[h.name, cueLabel(cue)?.toLowerCase().replace(/ (am|pm)$/, (m) => m.toUpperCase())].filter(Boolean).join(', ')}. Its diya is waiting on Today.`, ref: `habit:${h.id}`, navigateTo: '/today' };
    }
    case 'shrink_task': {
      if (!intent.taskId || !intent.step) throw badRequest('Which task should I make smaller?');
      const t = await shrinkTask(db, userId, tz, intent.taskId, intent.step);
      return { message: `Just start tiny: “${t.title}”. The full task is safe underneath.`, ref: `task:${t.id}`, navigateTo: '/today' };
    }
    case 'create_reminder': {
      const r = await createReminder(db, userId, tz, ReminderInput.parse({ title: intent.title, startAt: intent.at, rrule: intent.rrule ?? null, priority: intent.priority ?? 'medium' }));
      return { message: `Done! I'll remind you: “${r.title}” — ${fmt(r.nextFireAt!, tz)}${r.rrule ? `, ${describeRule(r.rrule)}` : ''}.`, ref: `reminder:${r.id}`, navigateTo: '/reminders' };
    }
    case 'create_event': {
      const endAt = intent.endAt ?? new Date(new Date(intent.startAt).getTime() + 3600_000).toISOString();
      const e = await createEvent(db, userId, CalendarEventInput.parse({ title: intent.title, startAt: intent.startAt, endAt, kind: intent.kind ?? 'event', allDay: intent.allDay ?? false, rrule: intent.rrule ?? null }));
      return { message: `Added “${e.title}” to your calendar on ${fmt(e.startAt, tz)}.`, ref: `event:${e.id}`, navigateTo: `/calendar?date=${localDate(new Date(e.startAt), tz)}` };
    }
    case 'create_task': {
      const t = await createTask(db, userId, TaskInput.parse({ title: intent.title, dueAt: intent.dueAt ?? null, priority: intent.priority ?? 'medium', estimateMinutes: intent.estimateMinutes ?? null }));
      return { message: `Added task “${t.title}”${t.dueAt ? `, due ${fmt(t.dueAt, tz)}` : ''}.`, ref: `task:${t.id}`, navigateTo: '/tasks' };
    }
    case 'log_water': {
      const w = await logWater(db, userId, intent.amountMl);
      const day = await waterDay(db, userId, localDate(new Date(), tz), tz);
      return { message: `Logged ${w.amountMl} ml 💧 You're at ${day.totalMl} ml of ${day.goalMl} ml today.`, ref: `water:${w.id}` };
    }
    case 'log_food': {
      const hour = Number(localTime(new Date(), tz).slice(0, 2));
      const meal = intent.meal ?? (hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : hour < 19 ? 'snack' : 'dinner');
      const mine = await db.query<{ id: string; name: string; portion: string | null; emoji: string | null; kcal: number; protein_g: number; fiber_g: number; source: string | null }>(
        'SELECT id, name, portion, emoji, kcal, protein_g, fiber_g, source FROM foods WHERE NOT archived',
      );
      const logged: string[] = [];
      const unmatched: string[] = [];
      let totalKcal = 0;
      for (const item of splitFoods(intent.text).map(parseItem)) {
        const ownRow = matchFood(item.name, mine);
        const own = ownRow ? { ...ownRow, proteinG: ownRow.protein_g, fiberG: ownRow.fiber_g } : null;
        const starter = own ? null : matchFood(item.name, STARTER_FOODS);
        const f = own ?? starter;
        if (!f) { unmatched.push(item.text); continue; }
        const servings = servingsFor(item, f.portion);
        const kcal = Math.round(f.kcal * servings);
        totalKcal += kcal;
        await db.query(
          'INSERT INTO food_logs (user_id, log_date, meal, food_id, name, emoji, servings, kcal, protein_g, fiber_g) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
          [userId, intent.date, meal, own?.id ?? null, f.name, f.emoji ?? null, servings, kcal, Math.round(f.proteinG * servings * 10) / 10, Math.round(f.fiberG * servings * 10) / 10],
        );
        logged.push(`${f.emoji ? `${f.emoji} ` : ''}${f.name} × ${servings} (${kcal} kcal)`);
      }
      if (!logged.length) return { message: `I couldn't match “${intent.text}” to a known food yet. Try Track → Body & Food → Describe it, and I'll learn it from there.` };
      return {
        message: `Logged for ${meal}: ${logged.join(', ')} — ${totalKcal} kcal total.${unmatched.length ? ` Couldn't match: ${unmatched.join(', ')}.` : ''}`,
        navigateTo: '/health',
      };
    }
    case 'log_sleep': {
      const s = await logSleep(db, userId, tz, SleepInput.parse({ bedtime: intent.bedtime, wakeTime: intent.wakeTime }));
      return { message: `Logged ${Math.floor(s.durationMinutes / 60)}h ${s.durationMinutes % 60}m of sleep. Sweet dreams paid off! 😴`, ref: `sleep:${s.id}`, navigateTo: '/health' };
    }
    case 'log_expense': {
      const tags = await resolveExpenseTags(db, intent.description, intent.tags);
      const e = await createExpense(
        db,
        userId,
        tz,
        ExpenseInput.parse({
          amount: intent.amount,
          description: intent.description,
          spentAt: intent.spentAt ?? new Date().toISOString(),
          paymentMethod: intent.paymentMethod ?? null,
          tagIds: tags.ids,
        }),
      );
      const currency = await getCurrency(db);
      return {
        message: `Logged ${money(e.amount, currency)} for “${e.description}”${e.tags.length ? ` · ${e.tags.map((t) => t.name).join(', ')}` : ''}.`,
        ref: `expense:${e.id}`,
        navigateTo: '/money?tab=expenses',
      };
    }
    case 'save_idea': {
      const s = await saveItem(db, userId, tz, SavedItemInput.parse({ url: intent.url ?? null, title: intent.title ?? null, note: intent.note ?? null, tags: intent.tags ?? [], tryOn: intent.tryOn ?? undefined }));
      return { message: `Saved “${s.title}” to try${s.tryOn ? ` on ${fmtDate(s.tryOn)}` : ''}. I'll suggest it when you plan${s.tryOn ? ' that day' : ' a day'}.`, ref: `saved:${s.id}`, navigateTo: '/plan/saved' };
    }
    case 'add_diary_entry': {
      const d = await addDiaryEntry(db, userId, { entryDate: intent.date, content: intent.content, kind: intent.kind, occurredAt: null });
      return { message: `Added to your diary for ${fmtDate(intent.date)}.`, ref: `diary:${d.id}`, navigateTo: `/diary?date=${intent.date}` };
    }
    default:
      throw badRequest('Nothing to execute');
  }
}

// ---------- queries ----------
async function answer(db: Db, userId: string, tz: string, intent: Intent): Promise<AssistantResponse | null> {
  switch (intent.intent) {
    case 'query_pending_tasks': {
      const tasks = await pendingTasks(db, 10);
      if (!tasks.length) return { kind: 'answer', message: 'You have no pending tasks — enjoy the free time! 🎉', parser: 'rules', navigateTo: '/tasks' };
      return {
        kind: 'answer',
        message: `You have ${tasks.length}${tasks.length === 10 ? '+' : ''} pending task${tasks.length > 1 ? 's' : ''}:\n${tasks.map((t) => `• ${t.title}${t.dueAt ? ` (due ${fmt(t.dueAt, tz)})` : ''}`).join('\n')}`,
        data: tasks,
        parser: 'rules',
        navigateTo: '/tasks',
      };
    }
    case 'query_water': {
      const d = await waterDay(db, userId, intent.date, tz);
      const pct = Math.round((d.totalMl / d.goalMl) * 100);
      return {
        kind: 'answer',
        message: d.logs.length
          ? `${intent.date === localDate(new Date(), tz) ? 'Today' : fmtDate(intent.date)} you drank ${d.totalMl} ml — ${pct}% of your ${d.goalMl} ml goal.`
          : `No water was logged for ${fmtDate(intent.date)}.`,
        parser: 'rules',
        navigateTo: '/health',
      };
    }
    case 'query_day': {
      const day = await loadDay(db, userId, intent.date, tz);
      const items = day.timeline.filter((t) => !t.hidden);
      if (!items.length) return { kind: 'answer', message: `I don't have any records for ${fmtDate(intent.date)}.`, parser: 'rules', navigateTo: `/diary?date=${intent.date}` };
      const lines = items.slice(0, 12).map((t) => `• ${t.at ? `${fmt(t.at, tz, false)} – ` : ''}${t.label}`);
      return {
        kind: 'answer',
        message: `Here's what I have for ${fmtDate(intent.date)}:\n${lines.join('\n')}${items.length > 12 ? `\n…and ${items.length - 12} more` : ''}`,
        parser: 'rules',
        navigateTo: `/diary?date=${intent.date}`,
      };
    }
    case 'query_events': {
      const { start, end } = dayRangeUtc(intent.date, tz);
      const events = await eventOccurrences(db, tz, start, end, { withPhotos: false });
      return {
        kind: 'answer',
        message: events.length
          ? `On ${fmtDate(intent.date)}:\n${events.map((e) => `• ${e.allDay ? 'All day' : fmt(e.occurrenceStart, tz, false)} – ${e.title}`).join('\n')}`
          : `Your calendar is clear on ${fmtDate(intent.date)}.`,
        parser: 'rules',
        navigateTo: `/calendar?date=${intent.date}`,
      };
    }
    case 'query_spending': {
      const today = localDate(new Date(), tz);
      const month = today.slice(0, 7);
      const [from, to, label] =
        intent.period === 'today'
          ? [today, today, 'today']
          : intent.period === 'week'
            ? [addDays(today, -6), today, 'in the last 7 days']
            : intent.period === 'last_month'
              ? [monthBounds(shiftMonth(month, -1)).first, monthBounds(shiftMonth(month, -1)).last, 'last month']
              : intent.period === 'year'
                ? [`${today.slice(0, 4)}-01-01`, today, 'this year']
                : [monthBounds(month).first, today, 'this month'];
      const currency = await getCurrency(db);
      let tagWhere = '';
      const params: unknown[] = [from, to];
      let tagName: string | null = null;
      if (intent.tag) {
        const t = await db.one<{ id: string; name: string }>('SELECT id, name FROM expense_tags WHERE lower(name) = lower($1)', [intent.tag]);
        if (t) {
          params.push(t.id);
          tagWhere = 'AND EXISTS (SELECT 1 FROM expense_tag_links x WHERE x.expense_id = e.id AND x.tag_id = $3)';
          tagName = t.name;
        } else {
          // No such tag: fall back to matching the description.
          params.push(`%${intent.tag}%`);
          tagWhere = 'AND e.description ILIKE $3';
          tagName = intent.tag;
        }
      }
      const r = (await db.one<{ total: number; count: number }>(
        `SELECT coalesce(sum(amount),0) AS total, count(*)::int AS count FROM expenses e WHERE spent_date BETWEEN $1 AND $2 ${tagWhere}`,
        params,
      ))!;
      const top = tagName
        ? []
        : await db.query<{ name: string; total: number }>(
            `SELECT t.name, sum(e.amount) AS total FROM expenses e JOIN expense_tag_links l ON l.expense_id = e.id JOIN expense_tags t ON t.id = l.tag_id
             WHERE e.spent_date BETWEEN $1 AND $2 GROUP BY t.id ORDER BY total DESC LIMIT 3`,
            [from, to],
          );
      const what = tagName ? ` on ${tagName}` : '';
      return {
        kind: 'answer',
        message: r.count
          ? `You spent ${money(r.total, currency)}${what} ${label} across ${r.count} expense${r.count > 1 ? 's' : ''}.${top.length ? `\nTop tags: ${top.map((t) => `${t.name} ${money(t.total, currency)}`).join(' · ')}` : ''}`
          : `No spending${what} recorded ${label}.`,
        parser: 'rules',
        navigateTo: '/money',
      };
    }
    case 'query_ideas': {
      const date = intent.date ?? localDate(new Date(), tz);
      // A day named: what fits it. Otherwise: everything still to try, soonest first.
      const ideas = intent.date ? await ideasFor(db, date, 5) : await openIdeas(db, date, 6);
      if (!ideas.length) return { kind: 'answer', message: 'Nothing saved to try yet. Share a reel or paste a link and tell me when you want to try it.', parser: 'rules', navigateTo: '/plan/saved' };
      const lines = ideas.map((i) => {
        const d = i.tryOn;
        const when = d && d >= localDate(new Date(), tz) ? ` (${d === date ? 'today' : fmtDate(d)}${i.tryAt ? ` at ${i.tryAt}` : ''})` : '';
        return `• ${i.title}${when}${i.note ? ` — ${i.note.slice(0, 80)}` : ''}`;
      });
      return { kind: 'answer', message: `From your saved list${intent.date ? ` for ${fmtDate(date)}` : ''}:\n${lines.join('\n')}\n\nWant to try one? Open it and tap “Add to tasks”.`, data: ideas, parser: 'rules', navigateTo: '/plan/saved' };
    }
    case 'plan_day':
      return { kind: 'navigate', message: `Let's plan ${fmtDate(intent.date)}. I'll suggest a schedule for you to review.`, navigateTo: `/my-day?date=${intent.date}&plan=1`, parser: 'rules' };
    case 'attach_photo':
      return { kind: 'navigate', message: `Choose a photo and I'll save it to ${fmtDate(intent.date)}.`, navigateTo: `/memories?upload=1&date=${intent.date}`, parser: 'rules' };
    default:
      return null;
  }
}

const CommandBody = AssistantCommandInput.extend({ context: z.string().trim().max(2000).optional() });

const intentTitle = (i: Intent) => (i.intent === 'create_habit' ? i.name.toLowerCase() : i.intent === 'shrink_task' ? (i.taskId ?? i.task) : 'title' in i && i.title ? i.title.trim().toLowerCase() : i.intent === 'save_idea' && i.url ? i.url : null);

/** Several writes from one message: preview each (with duplicate checks), one signed token for all. */
async function confirmBatch(db: Db, userId: string, tz: string, writes: Intent[], planDate: string | undefined, parser: 'ai' | 'rules', leftOver: string[]): Promise<AssistantResponse> {
  // The same item said twice in one message is saved once.
  const seen = new Set<string>();
  const unique = writes.filter((i) => {
    const key = intentTitle(i) ? `${i.intent}:${intentTitle(i)}` : null;
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (unique.length > MAX_BATCH) {
    leftOver.push(`I can save ${MAX_BATCH} things at a time. Please say the last ${unique.length - MAX_BATCH} again after this.`);
    unique.length = MAX_BATCH;
  }
  const items: NonNullable<AssistantResponse['items']> = [];
  for (const i of unique) {
    const p = await preview(db, i, tz);
    items.push({ title: p.title || 'Save', fields: p.fields, warnings: p.warnings });
  }
  const token = sign({ u: userId, n: randomUUID(), e: Date.now() + 10 * 60_000, i: unique, ...(planDate ? { p: planDate } : {}) });
  const noun = unique.every((i) => i.intent === 'create_task') ? 'task' : unique.every((i) => i.intent === 'log_expense') ? 'expense' : 'item';
  const what = `${unique.length} ${noun}${unique.length > 1 ? 's' : ''}`;
  const plan = planDate ? ` Then I'll open Plan My Day for ${fmtDate(planDate)} so you can review a schedule.` : '';
  return {
    kind: 'confirm',
    message: `I found ${what}. Untick anything you don't want, then confirm.${plan}`,
    items,
    warnings: leftOver,
    actionToken: token,
    parser,
  };
}

route(
  'assistantCommand',
  ['POST'],
  'assistant/command',
  async (ctx) => {
    const input = await ctx.body(CommandBody);
    const tz = ctx.user.timezone;
    const now = new Date();
    const text = input.context ? `${input.context} ${input.text}` : input.text;
    const extracted = await extractIntents(ctx.user.id, text, now, tz);
    const { parser, planDate } = extracted;

    const res = await ctx.db(async (db): Promise<AssistantResponse> => {
      const intents: Intent[] = [];
      for (const i of extracted.intents) intents.push(await resolveShrink(db, i));
      const clarify = intents.find((i) => i.intent === 'clarify');
      const writes = intents.filter((i) => WRITE_INTENTS.has(i.intent));
      // Offer everything that was clear, and say plainly what is not included. Nothing is saved until they confirm.
      const leftOver = writes.length
        ? intents.flatMap((i) => (i.intent === 'clarify' ? [`Not included yet. ${i.question}`] : WRITE_INTENTS.has(i.intent) ? [] : ['You also asked me something. Please ask that on its own.']))
        : [];
      const isBatch = writes.length > 1 || (writes.length === 1 && (!!planDate || leftOver.length > 0));
      const intent: Intent = clarify ?? (writes.length === 1 ? writes[0]! : intents[0]!);
      if (isBatch) return confirmBatch(db, ctx.user.id, tz, writes, planDate, parser, [...new Set(leftOver)]);
      if (intent.intent === 'clarify') return { kind: 'clarify', message: intent.question, parser, ...(extracted.intents.includes(intent) ? { data: { context: text } } : {}) };
      if (intent.intent === 'unknown')
        return {
          kind: 'error',
          message: "Sorry, I didn't catch that. Try “Remind me to call Mom at 6 PM”, “I drank 250 ml water” or “What did I do last Monday?”.",
          parser,
        };
      const a = await answer(db, ctx.user.id, tz, intent);
      if (a) return { ...a, parser };
      if (!WRITE_INTENTS.has(intent.intent)) return { kind: 'error', message: "I can't do that yet.", parser };

      if (AUTO_EXECUTE.has(intent.intent)) {
        const r = await execute(db, ctx.user.id, tz, intent);
        return { kind: 'done', message: r.message, navigateTo: r.navigateTo, parser, data: { ref: r.ref } };
      }
      const p = await preview(db, intent, tz);
      const token = sign({ u: ctx.user.id, n: randomUUID(), e: Date.now() + 10 * 60_000, i: [intent] });
      return {
        kind: 'confirm',
        message: p.warnings.length ? 'Please check before I save this:' : intent.intent === 'create_habit' ? 'Shall I stack this?' : intent.intent === 'shrink_task' ? 'Shall I make it smaller?' : 'Shall I save this?',
        preview: { title: p.title, fields: p.fields },
        warnings: p.warnings,
        actionToken: token,
        parser,
      };
    });
    return { data: res };
  },
  { rateLimit: { limit: 30, windowSec: 60 } },
);

route(
  'assistantConfirm',
  ['POST'],
  'assistant/confirm',
  async (ctx) => {
    const { actionToken, include } = await ctx.body(
      z.object({
        actionToken: z.string().min(10).max(16000),
        /** Indices of a batch the user kept ticked; omitted = all. */
        include: z.array(z.number().int().min(0).max(MAX_BATCH - 1)).max(MAX_BATCH).optional(),
      }),
    );
    const payload = verifyToken(actionToken, ctx.user.id);
    const chosen = include ? payload.i.filter((_, idx) => include.includes(idx)) : payload.i;
    if (!chosen.length) throw badRequest('Nothing selected to save');
    const tz = ctx.user.timezone;
    const data = await ctx.db(async (db): Promise<AssistantResponse> => {
      // Idempotency: the same confirmation can only execute once (double taps, retries).
      const label = chosen.length === 1 ? chosen[0]!.intent : `batch:${chosen.length}`;
      const claimed = await db.one('INSERT INTO assistant_actions (user_id, nonce, intent) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id', [ctx.user.id, payload.n, label]);
      if (!claimed) throw conflict('This action was already completed');
      // All in one transaction: either every chosen item is saved or none is.
      const results = [];
      for (const i of chosen) results.push(await execute(db, ctx.user.id, tz, i));
      const refs = results.map((r) => r.ref).filter(Boolean).join(',');
      await db.query('UPDATE assistant_actions SET result_ref = $3 WHERE user_id = $1 AND nonce = $2', [ctx.user.id, payload.n, refs || null]);

      const message =
        results.length === 1
          ? results[0]!.message
          : chosen.every((i) => i.intent === 'create_task')
            ? `Added ${results.length} tasks:\n${chosen.map((i) => `• ${'title' in i ? i.title : ''}`).join('\n')}`
            : chosen.every((i) => i.intent === 'log_expense')
              ? `Logged ${results.length} expenses:\n${results.map((r) => `• ${r.message.replace(/^Logged /, '')}`).join('\n')}`
              : `Saved ${results.length} items:\n${results.map((r) => `• ${r.message}`).join('\n')}`;
      if (payload.p)
        return { kind: 'navigate', message: `${message}\n\nOpening Plan My Day for ${fmtDate(payload.p)} — review the suggested schedule before saving it.`, navigateTo: `/my-day?date=${payload.p}&plan=1`, parser: 'rules' };
      const navigateTo =
        results.length === 1 ? results[0]!.navigateTo : chosen.every((i) => i.intent === 'create_task') ? '/tasks' : chosen.every((i) => i.intent === 'log_expense') ? '/money?tab=expenses' : undefined;
      return { kind: 'done', message, navigateTo, parser: 'rules' };
    });
    return { data };
  },
  { rateLimit: { limit: 30, windowSec: 60 } },
);

// ---------- Plan My Day ----------
async function buildPlan(db: Db, userId: string, date: string, tz: string): Promise<PlanProposal> {
  const prefs = await getPreferences(db, userId);
  const { start, end } = dayRangeUtc(date, tz);
  const ws = atLocalTime(date, prefs.dayStart, tz);
  const we = atLocalTime(date, prefs.dayEnd, tz);
  const events = (await eventOccurrences(db, tz, start, end, { withPhotos: false })).filter((e) => !e.allDay);
  const reminders = await db.query<{ title: string; next_fire_at: Date }>(
    "SELECT title, next_fire_at FROM reminders WHERE status = 'active' AND next_fire_at >= $1 AND next_fire_at < $2 ORDER BY next_fire_at",
    [start, end],
  );
  const tasks = camelAll<Task>(
    await db.query(
      `SELECT * FROM tasks WHERE status = 'pending' AND (scheduled_start IS NULL OR (scheduled_start >= $1 AND scheduled_start < $2))
       AND (due_at IS NULL OR due_at >= $1 - interval '30 days') ORDER BY created_at LIMIT 40`,
      [start, end],
    ),
  );
  const busy = events.map((e) => ({ start: new Date(e.occurrenceStart), end: new Date(e.occurrenceEnd), title: e.title }));
  const plannable = tasks.map((t) => ({ id: t.id, title: t.title, priority: t.priority, estimateMinutes: t.estimateMinutes, dueAt: t.dueAt ? new Date(t.dueAt) : null }));
  const now = date === localDate(new Date(), tz) ? new Date() : ws;
  const ideas = await ideasFor(db, date, 3);

  let order: string[] | undefined;
  let notes: string | null = null;
  let generator: 'ai' | 'rules' = 'rules';
  if (aiConfigured() && plannable.length > 1) {
    const aiRaw = await chatJson<unknown>(
      `You help order a person's tasks for one day. Return JSON {"order": [task ids, most sensible first], "notes": "one or two friendly sentences of advice"}.
Consider priority, due dates, energy (deep work earlier, light errands later) and the fixed events. Only use the provided ids. Do not invent tasks.
If "savedToTry" has items and the day has room, the notes may gently suggest one of them by its title (it's only a suggestion; never add it to the order).`,
      JSON.stringify({
        date,
        fixedEvents: busy.map((b) => ({ title: b.title, start: localTime(b.start, tz), end: localTime(b.end, tz) })),
        tasks: plannable.map((t) => ({ id: t.id, title: t.title, priority: t.priority, minutes: t.estimateMinutes ?? 30, due: t.dueAt ? localDate(t.dueAt, tz) : null })),
        savedToTry: ideas.map((i) => ({ title: i.title, note: i.note, forThisDay: i.reason === 'for_day' })),
      }),
      { userId, feature: 'plan_my_day', maxTokens: 500 },
    );
    const PlanAiReply = z.object({
      order: z.array(z.string().max(64)).max(40).optional(),
      notes: z.string().max(400).nullable().optional(),
    });
    const parsedAi = PlanAiReply.safeParse(aiRaw);
    const ai = parsedAi.success ? parsedAi.data : null;
    const ids = new Set(plannable.map((t) => t.id));
    if (ai?.order?.length) {
      // Only real task ids, each at most once; unsafe notes are dropped, not shown.
      order = [...new Set(ai.order.filter((id) => ids.has(id)))];
      notes = validateAiTextOutput(ai.notes, 400);
      if (order.length) generator = 'ai';
      else order = undefined;
    }
  }

  const plan = planDay({ windowStart: ws, windowEnd: we, now, busy, tasks: plannable, order });
  // Defence in depth: never propose anything that overlaps the calendar.
  const problems = validatePlan(plan.items, busy, ws, we);
  if (problems.length) throw new Error(`Planner produced an invalid plan: ${problems.join('; ')}`);
  return {
    date,
    items: plan.items.map((i) => ({ taskId: i.taskId, title: i.title, start: i.start.toISOString(), end: i.end.toISOString() })),
    fixed: [
      ...busy.map((b) => ({ title: b.title, start: b.start.toISOString(), end: b.end.toISOString(), kind: 'event' as const })),
      ...reminders.map((r) => ({ title: r.title, start: r.next_fire_at.toISOString(), end: r.next_fire_at.toISOString(), kind: 'reminder' as const })),
    ].sort((a, b) => a.start.localeCompare(b.start)),
    unscheduled: plan.unscheduled,
    freeMinutes: Math.round(plan.free.reduce((s, f) => s + (f.end.getTime() - f.start.getTime()), 0) / 60_000),
    notes:
      notes ??
      (plan.items.length
        ? ideas.some((i) => i.reason === 'for_day')
          ? `You saved “${ideas.find((i) => i.reason === 'for_day')!.title}” to try today — add it if you have the time.`
          : null
        : plannable.length
          ? 'Your day is already full — consider moving a task to tomorrow.'
          : ideas.length
            ? 'No pending tasks — a good day to try something from your saved list.'
            : 'No pending tasks to plan. Add a few tasks first!'),
    generator,
    ideas,
  };
}

route(
  'assistantPlanDay',
  ['POST'],
  'assistant/plan-day',
  async (ctx) => {
    const { date } = await ctx.body(PlanDayInput);
    const today = localDate(new Date(), ctx.user.timezone);
    if (date < today) throw badRequest("Can't plan a day in the past");
    if (date > addDays(today, 60)) throw badRequest('Plan up to 60 days ahead');
    return { data: await ctx.db((db) => buildPlan(db, ctx.user.id, date, ctx.user.timezone)) };
  },
  { rateLimit: { limit: 20, windowSec: 300 } },
);

/** Save an approved plan: sets tasks' scheduled_start only. Calendar events are never modified. */
route('assistantPlanApply', ['POST'], 'assistant/plan-day/apply', async (ctx) => {
  const input = await ctx.body(PlanDayApplyInput);
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    const prefs = await getPreferences(db, ctx.user.id);
    const { start, end } = dayRangeUtc(input.date, tz);
    const busy = (await eventOccurrences(db, tz, start, end, { withPhotos: false }))
      .filter((e) => !e.allDay)
      .map((e) => ({ start: new Date(e.occurrenceStart), end: new Date(e.occurrenceEnd) }));
    const items = input.items.map((i) => ({ taskId: i.taskId, start: new Date(i.start), end: new Date(i.end) }));
    const problems = validatePlan(items, busy, atLocalTime(input.date, prefs.dayStart, tz), atLocalTime(input.date, prefs.dayEnd, tz));
    if (problems.length) throw conflict('Your calendar changed since this plan was made — please re-plan.', problems);
    let saved = 0;
    for (const i of items) {
      const minutes = Math.round((i.end.getTime() - i.start.getTime()) / 60_000);
      const countMove = await trackRollover(db, i.taskId, tz);
      const r = await db.query(
        "UPDATE tasks SET scheduled_start = $2, estimate_minutes = coalesce(estimate_minutes, $3) WHERE id = $1 AND status = 'pending' RETURNING id",
        [i.taskId, i.start, Math.max(5, Math.min(1440, minutes))],
      );
      await countMove();
      saved += r.length;
    }
    return { saved };
  });
  return { data };
});
