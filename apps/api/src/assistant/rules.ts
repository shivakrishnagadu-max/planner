/**
 * Deterministic natural-language parser — the assistant's fallback when Azure OpenAI is not
 * configured or fails. Understands the common phrasings for every supported intent and asks a
 * clarifying question whenever a date, time or quantity is ambiguous instead of guessing.
 */
import { addDays, atLocalTime, dayOfWeek, localDate, localTime, periodOfRoutine, toRoutine } from '@lp/shared';
import { BYDAY, DAYS, NUMBER_WORDS, extractUrl, findDate, findRecurrence, findTime, tryWhen, type ParseContext } from '@lp/shared';
export type { ParseContext } from '@lp/shared';
import type { Intent } from './intents';

/** Remove matched phrases and filler to leave a clean title. */
function cleanTitle(original: string, remove: string[]): string {
  let t = original;
  for (const r of remove.filter(Boolean)) t = t.replace(new RegExp(r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ');
  t = t
    .replace(/^\s*(please\s+)?(can you\s+)?(remind me (to|about|that)?|set (a|an)?\s*reminder (to|for)?|create (a|an)?\s*reminder (to|for)?|add (a\s+)?task( to)?|add to my (to-?do|task) list|i need to|i have to|add (a|an)?\s*(event|meeting|appointment)|schedule (a|an)?)\s*/i, '')
    // Mid-sentence reminder clauses: "Book train so remind me tomorrow that to take the train ticket"
    .replace(/\s+so\s+(please\s+)?remind me\b[^,.;]*?\bthat\s+to\s+(?:take|get|buy|book|do)\s+(?:the|a|an)\s+/i, ' ')
    .replace(/\s+so\s+(please\s+)?remind me\b[^,.;]*?(?=\s+(?:to|about|that)\b)/i, ' ')
    .replace(/\bremind me\b\s*/gi, ' ')
    .replace(/\bo'?clock\b/gi, ' ')
    // Collapse a word repeated by the clause removal: "train train ticket" -> "train ticket"
    .replace(/\b(\w+)(\s+\1\b)+/gi, '$1')
    .replace(/(?:\s*\b(?:at|on|for|by|every|this|next|the|so)\b)+\s*$/i, '')
    .replace(/\s+(at|on|for|by)\s+(?=\s|$)/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '')
    // "every day at 8 AM to take vitamins" leaves "at to take vitamins"
    .replace(/^(?:(?:at|on|by|for)\s+)*to\s+/i, '')
    .trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

// ---------- money ----------
const CUR = String.raw`(?:rs\.?|inr|usd|eur|gbp|aed|sgd|aud|cad|₹|\$|€|£)`;
const CUR_WORD = String.raw`(?:rs\.?|rupees?|inr|dollars?|bucks|euros?|pounds?|dirhams?)`;
const AMOUNT = String.raw`${CUR}?\s*(\d[\d,]*(?:\.\d{1,2})?\s*k?)\s*${CUR_WORD}?`;

function toAmount(raw: string): number | null {
  const s = raw.replace(/,/g, '').trim().toLowerCase();
  const n = s.endsWith('k') ? Number(s.slice(0, -1)) * 1000 : Number(s);
  return Number.isFinite(n) && n > 0 && n < 1e12 ? Math.round(n * 100) / 100 : null;
}

function paymentMethodIn(s: string) {
  if (/\b(upi|gpay|google pay|phonepe|phone pe|paytm|bhim)\b/.test(s)) return 'upi' as const;
  if (/\b(credit card|debit card|by card|with card|on card|card)\b/.test(s)) return 'card' as const;
  if (/\b(in cash|by cash|cash)\b/.test(s)) return 'cash' as const;
  if (/\b(bank transfer|net ?banking|neft|imps|rtgs)\b/.test(s)) return 'bank' as const;
  if (/\b(wallet|amazon pay)\b/.test(s)) return 'wallet' as const;
  return null;
}

/** "tag it food", "tagged as travel", "#groceries #kids" → names. */
function tagsIn(text: string): { tags: string[]; strip: string[] } {
  const tags: string[] = [];
  const strip: string[] = [];
  for (const m of text.matchAll(/#([\p{L}\p{N}_-]{1,40})/gu)) {
    tags.push(m[1]!);
    strip.push(m[0]);
  }
  const m = text.match(/[,.;]?\s*\b(?:and\s+)?tag(?:ged)?\s+(?:it\s+|this\s+)?(?:as|with|under|in)?\s*([\p{L}\p{N} &,'-]{1,80}?)\s*$/iu);
  if (m) {
    tags.push(...m[1]!.split(/\s*(?:,|\band\b|&)\s*/i).map((t) => t.trim()).filter(Boolean));
    strip.push(m[0]);
  }
  return { tags: [...new Set(tags)].slice(0, 10), strip };
}

const EXPENSE_PATTERNS: { re: RegExp; amount: number; what: number }[] = [
  // "I spent 250 on groceries", "paid ₹1,200 for the electricity bill"
  { re: new RegExp(String.raw`\b(?:spent|paid|gave)\s+${AMOUNT}\s+(?:on|for|at|to|towards)\s+(.+)`, 'i'), amount: 1, what: 2 },
  // "spent on groceries 250"
  { re: new RegExp(String.raw`\b(?:spent|paid)\s+(?:on|for)\s+(.+?)\s+${AMOUNT}\s*$`, 'i'), amount: 2, what: 1 },
  // "bought milk for 60"
  { re: new RegExp(String.raw`\bbought\s+(.+?)\s+(?:for|at)\s+${AMOUNT}`, 'i'), amount: 2, what: 1 },
  // "add expense 300 for taxi", "log an expense of 99 for Netflix"
  { re: new RegExp(String.raw`\b(?:add|log|record)\s+(?:an?\s+)?expense\s+(?:of\s+)?${AMOUNT}\s+(?:on|for)\s+(.+)`, 'i'), amount: 1, what: 2 },
  // "lunch cost 250", "the cab was 300"
  { re: new RegExp(String.raw`^(?:the\s+|my\s+)?(.+?)\s+(?:cost|costs|was|came to)\s+(?:me\s+)?${AMOUNT}`, 'i'), amount: 2, what: 1 },
];

/** One spending statement → log_expense (or a clarifying question), else null. */
export function parseExpense(text: string, ctx: ParseContext): Intent | null {
  const s = text.toLowerCase();
  // "Add to my diary that I spent 200 on lunch with Sam" is a diary entry.
  if (/^\s*(?:please\s+)?(?:(?:add|write|note|put|save)\s+(?:this\s+)?(?:to|in|into)\s+(?:my\s+)?(?:\w+'?s\s+)?(?:diary|journal)|dear diary)\b/.test(s)) return null;
  if (/\bremind|\b(need|have|got|want) to\b|\btomorrow\b|\bnext (week|month)\b/.test(s)) return null;
  // Past tense only: "pay rent" is a to-do or reminder, "paid rent" is spending.
  if (!/\b(spent|paid|gave|bought|expense|cost|costs|came to)\b/.test(s)) return null;
  const { tags, strip } = tagsIn(text);
  let body = text;
  for (const x of strip) body = body.replace(x, ' ');
  for (const p of EXPENSE_PATTERNS) {
    const m = body.match(p.re);
    if (!m) continue;
    const amount = toAmount(m[p.amount]!);
    if (amount == null) return { intent: 'clarify', question: 'How much was it? For example: “I spent 250 on groceries”.' };
    const date = findDate(s, ctx, 'past');
    const time = findTime(s);
    const method = paymentMethodIn(s);
    let what = m[p.what]!;
    for (const r of [date?.text, time && !/^(morning|afternoon|evening|tonight)$/.test(time.text) ? time.text : null]) if (r) what = what.replace(new RegExp(r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ');
    what = what
      .replace(/\b(?:via|by|using|with|through|in|on)\s+(?:upi|gpay|google pay|phonepe|phone pe|paytm|bhim|credit card|debit card|card|cash|bank transfer|net ?banking|neft|imps|wallet|amazon pay)\b/gi, ' ')
      .replace(/^\s*(?:the|my|a|an|some)\s+/i, '')
      .replace(/\s+(?:today|yesterday|this \w+|last night)\b/gi, ' ')
      .replace(/\s{2,}/g, ' ')
      .replace(/^[\s,.:;-]+|[\s,.:;!-]+$/g, '')
      .trim();
    if (!what) return { intent: 'clarify', question: `What was the ${amount} for?` };
    const description = what.charAt(0).toUpperCase() + what.slice(1);
    let spentAt: string | null = null;
    if (date && date.date !== localDate(ctx.now, ctx.timeZone)) spentAt = atLocalTime(date.date, time && !time.ambiguous ? time.hhmm : '12:00', ctx.timeZone).toISOString();
    else if (time && !time.ambiguous) {
      const at = atLocalTime(localDate(ctx.now, ctx.timeZone), time.hhmm, ctx.timeZone);
      if (at <= ctx.now) spentAt = at.toISOString();
    }
    return { intent: 'log_expense', amount, description: description.slice(0, 200), spentAt, paymentMethod: method, ...(tags.length ? { tags } : {}) };
  }
  return null;
}

function spendingPeriod(s: string): 'today' | 'week' | 'month' | 'last_month' | 'year' {
  if (/\blast month\b/.test(s)) return 'last_month';
  if (/\btoday\b/.test(s)) return 'today';
  if (/\b(this|last|past) week\b|\bweek\b/.test(s)) return 'week';
  if (/\b(this|past) year\b|\byear\b/.test(s)) return 'year';
  return 'month';
}

// ---------- several tasks in one message ----------
/** Words that start a to-do. Used to find task boundaries in run-on (often dictated) sentences. */
const ACTION_VERBS = new Set(
  ('learn study read write play sleep nap rest work call phone text email send buy shop pay book cook bake clean wash tidy iron vacuum mow ' +
    'go visit meet walk run jog exercise train practice practise prepare finish complete review fix repair pick drop take watch do make get ' +
    'check organise organize feed pack submit attend order renew update meditate pray help collect return print sort file reply research ' +
    'design build code test deploy draft edit plant water fetch bring hang charge').split(' '),
);
/** A verb right after one of these is part of the same phrase ("to play", "a walk", "go shop"). */
const NO_SPLIT_AFTER = new Set(
  ('to a an the my your our his her their its some any for of with will can could should must would i we you it this that these those ' +
    'not dont don\'t no more less good nice long quick short little early late').split(' '),
);
const TASK_LIST_LEAD = /^\s*(?:so\s+|ok(?:ay)?\s+)?(?:i(?:\s+(?:have|need|want|must|should|got|gotta|will\s+have)|'ve\s+got|'ll\s+have)\s*(?:to\s+)?|we\s+(?:have|need)\s+to\s+|my\s+(?:tasks|to-?dos?)\s+(?:are|is)\s*:?\s*|tasks?\s*:\s*|to-?dos?\s*:\s*|add\s+(?:these\s+)?tasks?\s*:?\s*)/i;
const PLAN_CUE_END = /[\s,.;]*(?:and\s+|then\s+|please\s+|can\s+you\s+|could\s+you\s+)*\b(?:plan|schedule|organi[sz]e)\s+(?:it|them|this|that|these|those|everything|it\s+all|my\s+day|the\s+day)(?:\s+for\s+me)?(?:\s+please)?[\s.!]*$/i;
const PLAN_CUE_START = /^\s*(?:please\s+)?(?:plan|schedule)\s+(?:my\s+day|the\s+day|today|tomorrow|my\s+day\s+(?:today|tomorrow))\s*[:,-]\s*/i;

function splitByVerbs(segment: string): string[] {
  const words = segment.split(/\s+/).filter(Boolean);
  if (!words.length || !ACTION_VERBS.has(words[0]!.toLowerCase())) return [segment];
  const out: string[][] = [[]];
  words.forEach((w, i) => {
    const lw = w.toLowerCase().replace(/[^a-z']/g, '');
    const prev = (words[i - 1] ?? '').toLowerCase().replace(/[^a-z']/g, '');
    if (i > 0 && ACTION_VERBS.has(lw) && !NO_SPLIT_AFTER.has(prev) && !ACTION_VERBS.has(prev)) out.push([]);
    out[out.length - 1]!.push(w);
  });
  return out.map((ws) => ws.join(' '));
}

/** Split on "and" only when a new action follows: "sleep and work on X" → 2, "play with my kid and dog" → 1. */
function splitOnAnd(part: string): string[] {
  const pieces = part.split(/\s+and\s+/i);
  const out = [pieces[0]!];
  for (const p of pieces.slice(1)) {
    if (ACTION_VERBS.has((p.split(/\s+/)[0] ?? '').toLowerCase())) out.push(p);
    else out[out.length - 1] += ` and ${p}`;
  }
  return out;
}

/** "learn AI, play with my kid and then sleep for some time and work on the planner" → 4 segments. */
export function splitTaskList(list: string): string[] {
  return list
    .replace(/\s+(?:and\s+)?i\s+(?:also\s+)?(?:have|need|want)\s+to\s+/gi, ', ')
    .split(/\s*(?:[,;]|\.\s+|\band\s+then\b|\bthen\b|\bafter\s+that\b|\bafterwards\b|\balso\b|\bplus\b)\s*/i)
    .flatMap(splitOnAnd)
    .flatMap(splitByVerbs)
    .map((s) => s.replace(/^\s*(?:and|or|i\s+(?:have|need)\s+to|to)\s+/i, '').replace(/[\s,.;:!-]+$/g, '').trim())
    .filter((s) => s.length > 1);
}

const WANT = String.raw`(?:please\s+)?(?:i(?:'d| would)?\s+(?:want|like|plan|wish)\s+to|help me(?:\s+to)?|(?:add|create|start|build)\s+(?:a\s+|the\s+)?(?:new\s+)?habit(?:\s+(?:to|of|:))?)`;
const HABIT_THEN_CUE = new RegExp(`^${WANT}\\s+(.+?),?\\s+(?:every ?day\\s+|daily\\s+)?(?:right |just )?after\\s+(.+?)(?:\\s+(?:every ?day|daily))?$`, 'i');
const CUE_THEN_HABIT = new RegExp(`^(?:every ?day\\s+)?(?:right |just )?after\\s+(.+?),?\\s+(?:i(?:'ll| will)|${WANT})\\s+(.+)$`, 'i');

/** "I want to stretch after evening tea" → a habit attached to that moment. */
function parseHabit(text: string, ctx: ParseContext): Intent | null {
  const t = text.trim().replace(/[’]/g, "'").replace(/[\s.!]+$/, '');
  const s = t.toLowerCase();
  // A date, a clock time or "after 2 hours" means one particular occasion, not a routine.
  if (/\bremind|\b(meeting|appointment|task)\b|\bafter\s+(?:\d|an?\s+(?:hour|minute|week|day|month|while)|half|one|two|three|four|five|ten|some|that|this|these|next)\b/.test(s)) return null;
  if (findDate(s, ctx) || findTime(s.replace(/\b(morning|noon|afternoon|evening|night|midnight)\b/g, ' '))) return null;
  const a = t.match(HABIT_THEN_CUE);
  const b = a ? null : t.match(CUE_THEN_HABIT);
  const name = (a?.[1] ?? b?.[2])?.trim();
  const after = (a?.[2] ?? b?.[1])?.trim();
  if (!name || !after || name.length > 120 || after.length > 80) return null;
  const routine = toRoutine(after);
  return { intent: 'create_habit', name: name.charAt(0).toUpperCase() + name.slice(1), after: routine, dayPeriod: periodOfRoutine(routine) };
}

/** "Shrink the quarterly report", "make my essay smaller", "the report feels too big today". */
function parseShrink(text: string): Intent | null {
  const t = text.trim().replace(/[\s.!]+$/, '');
  const m =
    t.match(/^(?:please\s+)?shrink\s+(.+?)(?:\s+(?:down\s+)?(?:to|into)\s+(?:a\s+)?(?:2|two)[\s-]*min(?:ute)?s?(?:\s+\w+)?)?$/i) ??
    t.match(/^(?:please\s+)?make\s+(.+?)\s+(?:smaller|tiny|easier to start)$/i) ??
    t.match(/^(.+?)\s+(?:is|feels|looks|seems)\s+too big(?:\s+(?:for\s+)?(?:today|now|right now))?$/i);
  const task = m?.[1]!
    .replace(/^(?:the|my|this)\s+/i, '')
    .replace(/^task\s+/i, '')
    .replace(/\s+task$/i, '')
    .replace(/^["“”']+|["“”']+$/g, '')
    .trim();
  return task ? { intent: 'shrink_task', task: task.slice(0, 200) } : null;
}

export interface ParsedCommands {
  intents: Intent[];
  /** The user also asked to plan that day ("… plan it"). */
  planDate?: string;
}

// ---------- different requests in one message ----------
type ClauseKind = 'reminder' | 'event' | 'todo' | 'task' | 'expense' | 'diary' | 'other';
const DAY_LEAD = String.raw`(?:(?:today|tonight|tomorrow|yesterday|day after tomorrow|last night|(?:on|next|this)\s+\w+)\s*,?\s+)?`;
const DAY_ONLY = /^\s*(?:(?:and|then|please)\s+)*(?:today|tonight|tomorrow|yesterday|day after tomorrow|last night|(?:on|next|this)\s+\w+)?\s*,?\s*$/i;
const POLITE = String.raw`(?:please\s+|(?:can|could)\s+you\s+(?:please\s+)?)?`;
/** Phrases that open a new request. The same words in the middle of a request ("call mom and Ravi") don't match. */
const OPENERS: { kind: ClauseKind; re: string; /** Clear enough to split on without "and" or a comma. */ strong?: boolean }[] = [
  { kind: 'reminder', re: String.raw`remind me (?:to|about|that|at|in|on|every|tomorrow|today|tonight)\b|set (?:a|an)\s+reminder\b|create (?:a|an)\s+reminder\b`, strong: true },
  { kind: 'task', re: String.raw`(?:add|create) (?:a |an |another )?(?:new )?task\b`, strong: true },
  { kind: 'event', re: String.raw`(?:schedule|add|create|book) (?:a |an |another )?(?:new )?(?:meeting|appointment|event)\b`, strong: true },
  { kind: 'diary', re: String.raw`(?:add|write|note|put|save)\s+(?:this\s+)?(?:to|in|into)\s+(?:my\s+)?(?:(?:today|yesterday)'?s\s+)?(?:diary|journal)\b|(?:dear diary|i(?:'m| am) grateful)\b`, strong: true },
  { kind: 'expense', re: String.raw`i (?:also )?(?:spent|paid|bought)\b`, strong: true },
  { kind: 'expense', re: String.raw`(?:spent|paid|bought)\b` },
  { kind: 'other', re: String.raw`i (?:also )?(?:drank|ate|slept)\b`, strong: true },
  { kind: 'other', re: String.raw`(?:i (?:also )?had|drank|ate|slept)\b|log (?:my )?(?:food|meal|breakfast|lunch|dinner|snack|\d)` },
  { kind: 'todo', re: String.raw`i (?:also )?(?:need|have|want) to\b` },
  { kind: 'other', re: String.raw`(?:shrink|how much|what (?:did|do|are|is)|show me)\b` },
];
const FUTURE = new Set<ClauseKind>(['reminder', 'event', 'todo', 'task']);
/** After these the opener belongs to the same sentence: "the money I spent", "so remind me", "if I need to". */
const JOINING = /\b(?:so|that|which|when|while|if|because|what|where|how|much|many|who|the|before|after|until|as|money|amount|all|everything|to)\s*$/i;

/** Cut a spoken paragraph where a new kind of request starts. Returns the original text, in order. */
export function splitRequests(text: string): { kind: ClauseKind; text: string }[] {
  const cuts: { at: number; from: number; kind: ClauseKind }[] = [];
  for (const o of OPENERS) {
    const start = new RegExp(`^\\s*${DAY_LEAD}${POLITE}(?:${o.re})`, 'i').exec(text);
    if (start) cuts.push({ at: 0, from: 0, kind: o.kind });
    const linked = new RegExp(`(?:\\s*[,;.!?\\n]+\\s*(?:(?:and|then|also|plus)\\s+)*|\\s+(?:(?:and|then|also|plus|after that)\\s+)+)(${DAY_LEAD}${POLITE}(?:${o.re}))`, 'gi');
    for (const m of text.matchAll(linked)) cuts.push({ at: m.index, from: m.index + m[0].length - m[1]!.length, kind: o.kind });
    if (!o.strong) continue;
    for (const m of text.matchAll(new RegExp(`\\s+(${POLITE}(?:${o.re}))`, 'gi')))
      if (!JOINING.test(text.slice(0, m.index))) cuts.push({ at: m.index, from: m.index + m[0].length - m[1]!.length, kind: o.kind });
  }
  cuts.sort((a, b) => a.at - b.at || a.from - b.from);
  const out: { kind: ClauseKind; text: string }[] = [];
  let kind: ClauseKind = 'other';
  let from = 0;
  const close = (to: number) => {
    const t = text.slice(from, to).trim();
    if (t) out.push({ kind, text: t });
  };
  for (const c of cuts) {
    if (c.from === 0) {
      kind = c.kind;
      continue;
    }
    if (c.at < from) continue; // the same opener found twice
    // "Tomorrow remind me …": the day belongs to what follows it.
    if (DAY_ONLY.test(text.slice(from, c.at))) {
      kind = c.kind;
      continue;
    }
    // A diary entry runs on; only an explicit command ends it.
    if (kind === 'diary' && !['reminder', 'task', 'event'].includes(c.kind)) continue;
    // "I need to … and I need to …" is one to-do list and shares its day.
    if (kind === c.kind && kind === 'todo') continue;
    close(c.at);
    kind = c.kind;
    from = c.from;
  }
  close(text.length);
  return out;
}

/**
 * Entry point. A message can hold several different requests ("remind me to … and I spent … and add
 * a task …"): each is read on its own, so none of them swallows the rest.
 */
export function parseCommands(input: string, ctx: ParseContext): ParsedCommands {
  const text = input.trim();
  if (extractUrl(text) || parseHabit(text, ctx)) return parseRequest(text, ctx);
  const parts = splitRequests(text);
  if (parts.length < 2) return parseRequest(text, ctx);

  // "Tomorrow remind me to X and remind me to Y": the opening day covers both.
  const lead = parts[0]!.text.toLowerCase().match(/^(today|tonight|tomorrow|day after tomorrow|yesterday|last night)\b/)?.[1];
  const leadIsPast = lead === 'yesterday' || lead === 'last night';
  const intents: Intent[] = [];
  let planDate: string | undefined;
  for (const [i, part] of parts.entries()) {
    const shares = lead && i > 0 && (leadIsPast ? part.kind === 'expense' : FUTURE.has(part.kind)) && !findDate(part.text.toLowerCase(), ctx, leadIsPast ? 'past' : 'future');
    const r = parseRequest(shares ? `${lead} ${part.text}` : part.text, ctx);
    planDate ??= r.planDate;
    const said = part.text.length > 80 ? `${part.text.slice(0, 79)}…` : part.text;
    for (const x of r.intents) {
      // Say which part needs an answer; the others are still understood.
      if (x.intent === 'clarify') intents.push({ intent: 'clarify', question: `“${said}”: ${x.question}`.slice(0, 300) });
      else if (x.intent === 'unknown') intents.push({ intent: 'clarify', question: `I didn’t understand “${said}”.` });
      else intents.push(x);
    }
  }
  return { intents, ...(planDate ? { planDate } : {}) };
}

/**
 * One kind of request. Recognises messages that list several to-dos (optionally ending in "plan it") and
 * returns one create_task per item; everything else goes through the single-intent parser.
 */
function parseRequest(input: string, ctx: ParseContext): ParsedCommands {
  const text = input.trim();
  const s = text.toLowerCase().replace(/[’']/g, "'");
  const single = (): ParsedCommands => ({ intents: [parseCommand(text, ctx)] });
  // A link is something to save for later, whatever else the message says.
  if (extractUrl(text)) return single();
  // One habit or one task to shrink, even when it contains "and" ("stretch and breathe after tea").
  const own = parseHabit(text, ctx) ?? parseShrink(text);
  if (own) return { intents: [own] };

  // "Yesterday I spent 200 on lunch and 300 on the cab" → two expenses.
  if (/\b(spent|paid)\b/.test(s) && !/\bhow much\b/.test(s)) {
    // "…, tag it food" at the end applies to every expense in the message.
    const { tags, strip } = tagsIn(text);
    let body = text;
    for (const x of strip) body = body.replace(x, ' ');
    const parts = body.split(/\s*(?:,|;|\band\b|\balso\b)\s*(?=(?:(?:i\s+)?(?:spent|paid)\s+)?(?:rs\.?|inr|₹|\$|€|£)?\s*\d)/i).filter((p) => p.trim());
    if (parts.length > 1 && parts.length <= 10) {
      const date = findDate(s, ctx, 'past');
      const intents = parts.map((p, i) => {
        let seg = i === 0 || /\b(spent|paid|bought|cost)\b/i.test(p) ? p : `spent ${p}`;
        if (date && !findDate(seg.toLowerCase(), ctx, 'past')) seg = `${date.text} ${seg}`;
        const x = parseExpense(seg, ctx);
        return x?.intent === 'log_expense' && tags.length ? { ...x, tags: [...new Set([...(x.tags ?? []), ...tags])] } : x;
      });
      if (intents.every((x) => x?.intent === 'log_expense')) return { intents: intents as Intent[] };
    }
  }
  // Reminders, events, logs and spending have their own phrasing; only to-do lists are split here.
  if (/\bremind|\b(meeting|appointment)\b|\b(drank|slept|woke)\b|\b(diary|journal)\b|\b(spent|paid|bought|expense)\b/.test(s)) return single();

  let body = text.replace(/[’]/g, "'");
  const planCue = PLAN_CUE_END.test(body) || PLAN_CUE_START.test(body);
  body = body.replace(PLAN_CUE_END, '').replace(PLAN_CUE_START, (m) => (/\btomorrow\b/i.test(m) ? 'tomorrow ' : /\btoday\b/i.test(m) ? 'today ' : ''));
  const hasTaskCue = TASK_LIST_LEAD.test(body.replace(/^\s*(?:today|tonight|tomorrow|day after tomorrow|on \w+day|this \w+|next \w+)\s*,?\s*/i, ''));
  if (!planCue && !hasTaskCue) return single();

  const date = findDate(body.toLowerCase(), ctx);
  if (date) body = body.replace(new RegExp(date.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ');
  body = body.replace(/\s{2,}/g, ' ').replace(/^[\s,]+/, '').replace(TASK_LIST_LEAD, '');
  const segments = splitTaskList(body);
  if (!segments.length) return single();
  if (segments.length === 1 && !planCue) return single();
  if (segments.length > 10) return { intents: [{ intent: 'clarify', question: 'That is a lot at once — please send up to 10 tasks per message.' }] };

  const intents: Intent[] = [];
  for (const seg of segments) {
    const ls = seg.toLowerCase();
    const segDate = findDate(ls, ctx);
    const time = findTime(ls);
    const dur = ls.match(/\bfor\s+(\d+|an?|one|two|three|half an?)\s*(hours?|hrs?|minutes?|mins?)\b/);
    const n = dur ? (dur[1]!.startsWith('half') ? 0.5 : Number(dur[1]) || (dur[1]!.startsWith('a') ? 1 : NUMBER_WORDS[dur[1]!] ?? 1)) : 0;
    const estimate = dur ? Math.round(/^h/.test(dur[2]!) ? n * 60 : n) : null;
    const priority = /\b(urgent|asap)\b/.test(ls) ? 'urgent' : /\b(important|high priority)\b/.test(ls) ? 'high' : undefined;
    const day = segDate?.date ?? date?.date;
    const due = day ? atLocalTime(day, time && !time.ambiguous ? time.hhmm : '18:00', ctx.timeZone).toISOString() : null;
    const title = cleanTitle(seg, [segDate?.text ?? '', time?.text ?? '', dur?.[0] ?? '', 'urgent', 'asap', 'important', 'high priority']);
    if (!title) continue;
    intents.push({ intent: 'create_task', title, dueAt: due, ...(priority ? { priority } : {}), ...(estimate && estimate >= 5 ? { estimateMinutes: Math.min(1440, estimate) } : {}) });
  }
  if (!intents.length) return single();
  return { intents, ...(planCue ? { planDate: date?.date ?? localDate(ctx.now, ctx.timeZone) } : {}) };
}

export function parseCommand(input: string, ctx: ParseContext): Intent {
  const text = input.trim();
  const s = text.toLowerCase().replace(/[’']/g, "'");
  const today = localDate(ctx.now, ctx.timeZone);

  // ---- saved to try ----
  const url = extractUrl(text);
  if (url) {
    const { tags, strip } = tagsIn(text);
    let note = text.replace(url, ' ');
    for (const x of strip) note = note.replace(x, ' ');
    note = note
      .replace(/^\s*(please\s+)?(save|add|keep|bookmark|store)\s+(this|it|that)?\s*(link|reel|video|post|recipe)?\s*(to\s+(my\s+)?(saved|list|planner|ideas))?\s*[:,-]?\s*/i, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return { intent: 'save_idea', url, note: note || null, tags, tryOn: tryWhen(note, ctx)?.date ?? null };
  }
  if (/\bwhat (did|have) i saved?\b|\bsaved (ideas|links|things|list|reels|videos|recipes)\b|\bideas? (to try|for (today|tonight|tomorrow|the weekend|this weekend|\w+day))\b|\bsomething (new |fun )?to try\b|\bwhat (can|should) i try\b|\bmy (try|to-try) list\b/.test(s)) {
    const when = tryWhen(s, ctx);
    return { intent: 'query_ideas', date: when?.date ?? null };
  }

  // ---- habit stacking & 2-minute shrink ----
  const own = parseHabit(text, ctx) ?? parseShrink(text);
  if (own) return own;

  // ---- queries ----
  if (/\bhow much water\b|\bwater (did i|have i)\b/.test(s)) return { intent: 'query_water', date: findDate(s, ctx, 'past')?.date ?? today };
  if (/\b(pending|open|outstanding|remaining) tasks\b|\bwhat (tasks|do i (still )?have to do)\b|\bshow (me )?my tasks\b|\bmy to-?do/.test(s))
    return { intent: 'query_pending_tasks' };
  if (/\bwhat did i do\b|\bhow was my day\b|\bwhat happened\b/.test(s)) return { intent: 'query_day', date: findDate(s, ctx, 'past')?.date ?? today };
  if (/\b(what'?s|what is|show) (on )?(my )?(calendar|schedule|agenda)|\bwhat (events|meetings) do i have\b|\bwhat do i have (on|today|tomorrow)/.test(s))
    return { intent: 'query_events', date: findDate(s, ctx)?.date ?? today };

  // ---- money ----
  if (/\bhow much (did|have) i (spent|spend|paid)\b|\bwhat (did|have) i spen[dt]\b|\b(show|what'?s|what is)\s+(me\s+)?my (spending|expenses)\b|\bmy (spending|expenses) (today|this|last)\b/.test(s)) {
    const tagM = s.match(/\bon\s+([a-z][\w &'-]{0,38}?)\s*(?:\b(?:this|last|today|in|so far)\b|[?.!]|$)/);
    return { intent: 'query_spending', period: spendingPeriod(s), tag: tagM?.[1]?.trim() || null };
  }
  const expense = parseExpense(text, ctx);
  if (expense) return expense;

  // ---- plan my day ----
  if (/\bplan (my|the) day\b|\bplan (today|tomorrow)\b|\bplan my (morning|schedule)\b/.test(s)) return { intent: 'plan_day', date: findDate(s, ctx)?.date ?? today };

  // ---- photo ----
  if (/\b(save|add|upload|attach) (this |a |the )?(picture|photo|pic|image)\b/.test(s)) return { intent: 'attach_photo', date: findDate(s, ctx, 'past')?.date ?? today };

  // "Drink water every two hours", "Stretch every day at 7 AM" → recurring reminder.
  if (!/\bremind/.test(s) && /\bevery\b|\bdaily\b/.test(s) && findRecurrence(s)) return parseCommand(`remind me to ${text}`, ctx);

  // ---- food ----
  const food = text.match(/^(?:please\s+)?(?:i\s+)?(?:ate|had|have eaten|just ate|just had|eaten)\s+(.+)$/i)
    ?? text.match(/^(?:please\s+)?log\s+(?:my\s+)?(?:food|meal|breakfast|lunch|dinner|snack)\s*[:,-]?\s*(.+)$/i);
  if (food && !/\bwater\b/i.test(food[1]!) && !/\bremind\b/i.test(s)) {
    const meal = (s.match(/\b(breakfast|lunch|dinner|snack)\b/)?.[1] ?? null) as 'breakfast' | 'lunch' | 'dinner' | 'snack' | null;
    const body = food[1]!
      .replace(/\s*\b(?:for|at)\s+(?:breakfast|lunch|dinner|snack)\b/gi, ' ')
      .replace(/\s*[,.;]?\s*\blog\s+(?:it|this|that)\b\s*[.!]?\s*$/i, '')
      .replace(/\s{2,}/g, ' ').trim();
    if (body) return { intent: 'log_food', text: body, meal, date: findDate(s, ctx, 'past')?.date ?? today };
  }

  // ---- water ----
  if (!/\bremind/.test(s) && /\b(drank|drink|had|log(ged)?)\b.*\bwater\b|\bwater\b.*\b\d+\s*(ml|l)\b/.test(s)) {
    const ml = s.match(/(\d+(?:\.\d+)?)\s*(ml|millilit(?:er|re)s?)\b/);
    const l = s.match(/(\d+(?:\.\d+)?|one|two|half a?)\s*(l|lit(?:er|re)s?)\b/);
    if (ml) return { intent: 'log_water', amountMl: Math.round(Number(ml[1])) };
    if (l) {
      const n = Number(l[1]) || (l[1]!.startsWith('half') ? 0.5 : NUMBER_WORDS[l[1]!] ?? 0);
      if (n > 0) return { intent: 'log_water', amountMl: Math.round(n * 1000) };
    }
    if (/\b(glass|glasses|cup|cups|bottle|bottles)\b/.test(s))
      return { intent: 'clarify', question: 'How many millilitres was that? For example: “I drank 250 ml water”.' };
    return { intent: 'clarify', question: 'How much water did you drink? For example: “I drank 500 ml water”.' };
  }

  // ---- sleep ----
  if (/\b(slept|went to (bed|sleep)|fell asleep)\b.*\b(woke|got up)\b|\bwoke up\b.*\b(slept|bed)\b/.test(s)) {
    const parts = s.split(/\b(?:and|,)\s*(?=woke|got up|i woke)/);
    const bedT = findTime(parts[0] ?? '');
    const wakeT = findTime(parts.slice(1).join(' ') || '');
    if (!bedT || !wakeT) return { intent: 'clarify', question: 'What time did you go to sleep and wake up? For example: “I slept at 11 PM and woke up at 7 AM”.' };
    if (bedT.ambiguous || wakeT.ambiguous) return { intent: 'clarify', question: 'Was that AM or PM? For example: “I slept at 11 PM and woke up at 7 AM”.' };
    const dateHint = findDate(s, ctx, 'past')?.date;
    // Wake = the most recent past occurrence of the wake time (or on the hinted date).
    let wakeDate = dateHint ?? today;
    let wake = atLocalTime(wakeDate, wakeT.hhmm, ctx.timeZone);
    if (!dateHint && wake > ctx.now) {
      wakeDate = addDays(today, -1);
      wake = atLocalTime(wakeDate, wakeT.hhmm, ctx.timeZone);
    }
    let bed = atLocalTime(wakeDate, bedT.hhmm, ctx.timeZone);
    if (bed >= wake) bed = atLocalTime(addDays(wakeDate, -1), bedT.hhmm, ctx.timeZone);
    return { intent: 'log_sleep', bedtime: bed.toISOString(), wakeTime: wake.toISOString() };
  }

  // ---- diary ----
  const diary = text.match(/^(?:please\s+)?(?:add|write|note|put|save)\s+(?:this\s+)?(?:to|in|into)\s+(?:my\s+)?(?:(today'?s|yesterday'?s|tomorrow'?s)\s+)?(?:diary|journal)(?:\s+(?:that|:))?\s*:?\s*(.+)$/i)
    ?? text.match(/^(?:dear diary|journal|diary)[,:]?\s+(.+)$/i);
  if (diary || /\bi(?:'m| am) grateful (for|that)\b/.test(s)) {
    const content = (diary ? diary[diary.length - 1] : text)!.trim();
    const day = diary && diary.length > 2 && diary[1] ? (diary[1].toLowerCase().startsWith('yesterday') ? addDays(today, -1) : today) : today;
    const kind = /\bgrateful\b/.test(s) ? 'gratitude' : 'journal';
    if (!content) return { intent: 'clarify', question: 'What would you like me to add to your diary?' };
    return { intent: 'add_diary_entry', date: day, content: content.charAt(0).toUpperCase() + content.slice(1), kind };
  }

  // ---- reminders ----
  const isReminder = /\bremind(er)?\b/.test(s);
  const isEvent = /\b(meeting|appointment|event|schedule|calendar)\b/.test(s) && !isReminder;
  const isTask = /\b(add (a )?task|to-?do|i need to|i have to)\b/.test(s) && !isReminder;

  if (isReminder) {
    // "in 10 minutes", "after 2 hours", "in half an hour" → a one-off reminder that long from now.
    const rel = s.match(/\b(?:in|after)\s+(\d+(?:\.\d+)?|an?|one|two|three|four|five|ten|fifteen|twenty|thirty|half an?)\s*(minutes?|mins?|hours?|hrs?)\b/);
    if (rel && !/\bevery\b/.test(s)) {
      const words: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30 };
      const n = rel[1]!.startsWith('half') ? 0.5 : Number(rel[1]) || words[rel[1]!] || 1;
      const minutes = Math.max(1, Math.round(/^h/.test(rel[2]!) ? n * 60 : n));
      // Every repeat of the phrase goes (a clarifying answer can repeat it), plus a dangling "a"/"and".
      const phrase = new RegExp(`\\s*\\b(?:in|after)\\s+${rel[1]!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*${rel[2]}\\b`, 'gi');
      let title = cleanTitle(text.replace(phrase, ' ').replace(/\s{2,}/g, ' '), []).replace(/\s+\b(a|an|and|the)$/i, '');
      title = title.replace(/^(a|an)\s+/i, '');
      if (!title) return { intent: 'clarify', question: 'What should I remind you about?' };
      return { intent: 'create_reminder', title, at: new Date(ctx.now.getTime() + minutes * 60_000).toISOString(), rrule: null };
    }
    const date = findDate(s, ctx);
    const rec = findRecurrence(s, date?.date);
    const time = findTime(s);
    const birthday = /\b(birthday|anniversary)\b/.test(s);
    if (!time && !birthday && !rec?.rrule.startsWith('FREQ=HOURLY') && !rec?.rrule.startsWith('FREQ=MINUTELY'))
      return { intent: 'clarify', question: 'What time should I remind you?' };
    if (time?.ambiguous) return { intent: 'clarify', question: `Did you mean ${time.hhmm.replace(/^0/, '')} AM or PM?` };
    let hhmm = time?.hhmm ?? (birthday ? '09:00' : localTime(new Date(ctx.now.getTime() + 60_000), ctx.timeZone));
    let day = date?.date ?? today;
    if (rec?.rrule.startsWith('FREQ=WEEKLY;BYDAY=') && !date) {
      const target = BYDAY.indexOf(rec.rrule.split('BYDAY=')[1]!.slice(0, 2));
      day = addDays(today, (target - dayOfWeek(today) + 7) % 7);
    }
    let at = atLocalTime(day, hhmm, ctx.timeZone);
    // "at 9 PM" with no date and already past today → tomorrow (one-time) or next occurrence.
    if (!date && at <= ctx.now) {
      if (rec?.rrule.startsWith('FREQ=HOURLY') || rec?.rrule.startsWith('FREQ=MINUTELY')) {
        at = new Date(ctx.now.getTime() + 60_000);
        hhmm = localTime(at, ctx.timeZone);
      } else at = atLocalTime(addDays(day, 1), hhmm, ctx.timeZone);
    }
    let title = cleanTitle(text, [date?.text ?? '', rec?.text ?? '', time?.text ?? '']);
    title = title.replace(/^(a|an)\s+/i, '').replace(/\s*(for|on)\s*$/i, '');
    if (birthday && /^(birthday|anniversary)( reminder)?$/i.test(title)) title = title.toLowerCase().includes('anniversary') ? 'Anniversary 💝' : 'Birthday 🎂';
    if (!title) return { intent: 'clarify', question: 'What should I remind you about?' };
    return { intent: 'create_reminder', title, at: at.toISOString(), rrule: rec?.rrule ?? null };
  }

  if (isEvent) {
    const date = findDate(s, ctx);
    const time = findTime(s);
    if (!date && !time) return { intent: 'clarify', question: 'When is it? For example: “Meeting with Sam tomorrow at 3 PM”.' };
    if (time?.ambiguous) return { intent: 'clarify', question: `Did you mean ${time.hhmm.replace(/^0/, '')} AM or PM?` };
    if (!time) return { intent: 'clarify', question: 'What time does it start?' };
    const rec = findRecurrence(s, date?.date);
    const dur = s.match(/\bfor\s+(\d+|an?|one|two)\s*(hours?|hrs?|minutes?|mins?)\b/);
    const n = dur ? Number(dur[1]) || (dur[1]!.startsWith('a') ? 1 : NUMBER_WORDS[dur[1]!] ?? 1) : 1;
    const minutes = dur ? (/^h/.test(dur[2]!) ? n * 60 : n) : 60;
    const start = atLocalTime(date?.date ?? today, time.hhmm, ctx.timeZone);
    const kind = /\bmeeting\b/.test(s) ? 'meeting' : /\bappointment\b/.test(s) ? 'appointment' : 'event';
    const title = cleanTitle(text, [date?.text ?? '', time.text, rec?.text ?? '', dur?.[0] ?? '']).replace(/^(add|create|schedule)\s+(an?\s+)?/i, '') || (kind === 'meeting' ? 'Meeting' : 'Appointment');
    return { intent: 'create_event', title, startAt: start.toISOString(), endAt: new Date(start.getTime() + minutes * 60_000).toISOString(), kind, rrule: rec?.rrule ?? null };
  }

  if (isTask) {
    const date = findDate(s, ctx);
    const time = findTime(s);
    const priority = /\b(urgent|asap)\b/.test(s) ? 'urgent' : /\b(important|high priority)\b/.test(s) ? 'high' : undefined;
    const due = date ? atLocalTime(date.date, time && !time.ambiguous ? time.hhmm : '18:00', ctx.timeZone).toISOString() : null;
    const title = cleanTitle(text, [date?.text ?? '', time?.text ?? '', 'urgent', 'asap', 'important', 'high priority']);
    if (!title) return { intent: 'clarify', question: 'What is the task?' };
    return { intent: 'create_task', title, dueAt: due, ...(priority ? { priority } : {}) };
  }

  // Bare "<thing> at 9 PM tomorrow" → treat as reminder candidate only if a time is present.
  if (/\b(pay|call|buy|book|take|send|email|visit)\b/.test(s)) {
    const time = findTime(s);
    const date = findDate(s, ctx);
    if (time || date) return parseCommand(`remind me to ${text}`, ctx);
    return parseCommand(`I need to ${text}`, ctx);
  }

  return { intent: 'unknown' };
}
