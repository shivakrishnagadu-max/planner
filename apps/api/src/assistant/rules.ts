/**
 * Deterministic natural-language parser — the assistant's fallback when Azure OpenAI is not
 * configured or fails. Understands the common phrasings for every supported intent and asks a
 * clarifying question whenever a date, time or quantity is ambiguous instead of guessing.
 */
import { addDays, atLocalTime, dayOfWeek, localDate, localTime } from '@lp/shared';
import type { Intent } from './intents';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, half: 0.5 };

export interface ParseContext {
  now: Date;
  timeZone: string;
}

interface TimeMatch {
  hhmm: string;
  ambiguous: boolean;
  text: string;
}

/** Find a clock time. "9 pm", "9:30am", "21:00", "noon", "midnight". "at 9" is ambiguous. */
export function findTime(s: string): TimeMatch | null {
  let m = s.match(/\b(noon|midday)\b/);
  if (m) return { hhmm: '12:00', ambiguous: false, text: m[0] };
  m = s.match(/\bmidnight\b/);
  if (m) return { hhmm: '00:00', ambiguous: false, text: m[0] };
  m = s.match(/\b(\d{1,2})(?::|\.)?(\d{2})?\s*(a\.?m\.?|p\.?m\.?)(?=\W|$)/);
  if (m) {
    let h = Number(m[1]);
    const min = Number(m[2] ?? 0);
    if (h < 1 || h > 12 || min > 59) return null;
    const pm = m[3]!.startsWith('p');
    if (pm && h !== 12) h += 12;
    if (!pm && h === 12) h = 0;
    return { hhmm: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`, ambiguous: false, text: m[0] };
  }
  m = s.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (m) {
    const h = Number(m[1]);
    // "09:30" or "21:30" are explicit 24h; "9:30" with h<=12 is ambiguous.
    const explicit = m[1]!.length === 2 || h > 12 || h === 0;
    return { hhmm: `${String(h).padStart(2, '0')}:${m[2]}`, ambiguous: !explicit, text: m[0] };
  }
  m = s.match(/\bat\s+(\d{1,2})\b(?!\s*(?:ml|l\b|liters?|litres?|minutes?|mins?|hours?|hrs?|th|st|nd|rd))/);
  if (m) {
    const h = Number(m[1]);
    if (h >= 13 && h <= 23) return { hhmm: `${h}:00`, ambiguous: false, text: m[0] };
    if (h >= 1 && h <= 12) return { hhmm: `${String(h).padStart(2, '0')}:00`, ambiguous: true, text: m[0] };
  }
  if (/\bmorning\b/.test(s)) return { hhmm: '09:00', ambiguous: false, text: 'morning' };
  if (/\bafternoon\b/.test(s)) return { hhmm: '15:00', ambiguous: false, text: 'afternoon' };
  if (/\bevening\b/.test(s)) return { hhmm: '19:00', ambiguous: false, text: 'evening' };
  if (/\btonight\b/.test(s)) return { hhmm: '20:00', ambiguous: false, text: 'tonight' };
  return null;
}

/** Find a calendar date relative to today in the user's zone. */
export function findDate(s: string, ctx: ParseContext, direction: 'future' | 'past' = 'future'): { date: string; text: string } | null {
  const today = localDate(ctx.now, ctx.timeZone);
  let m = s.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (m) return { date: m[1]!, text: m[0] };
  if ((m = s.match(/\bday after tomorrow\b/))) return { date: addDays(today, 2), text: m[0] };
  if ((m = s.match(/\b(today|tonight|this (?:morning|afternoon|evening))\b/))) return { date: today, text: m[0] };
  if ((m = s.match(/\btomorrow\b/))) return { date: addDays(today, 1), text: m[0] };
  if ((m = s.match(/\byesterday|last night\b/))) return { date: addDays(today, -1), text: m[0] };
  m = s.match(/\b(next|last|this|on|coming)?\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (m) {
    const target = DAYS.indexOf(m[2]!);
    const cur = dayOfWeek(today);
    const mod = m[1];
    if (mod === 'last' || (direction === 'past' && mod !== 'next' && mod !== 'coming')) {
      let diff = (cur - target + 7) % 7;
      if (diff === 0) diff = 7;
      return { date: addDays(today, -diff), text: m[0] };
    }
    let diff = (target - cur + 7) % 7;
    if (mod === 'next' && diff === 0) diff = 7;
    return { date: addDays(today, diff), text: m[0] };
  }
  const monthRe = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  m = s.match(new RegExp(`\\b${monthRe}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`)) ?? null;
  let month: number | undefined;
  let day: number | undefined;
  if (m) {
    month = MONTHS.indexOf(m[1]!.slice(0, 3)) + 1;
    day = Number(m[2]);
  } else {
    m = s.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${monthRe}\\b`));
    if (m) {
      day = Number(m[1]);
      month = MONTHS.indexOf(m[2]!.slice(0, 3)) + 1;
    }
  }
  if (m && month && day && day <= 31) {
    let year = Number(today.slice(0, 4));
    let date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (direction === 'future' && date < today) date = `${++year}-${date.slice(5)}`;
    if (direction === 'past' && date > today) date = `${--year}-${date.slice(5)}`;
    if (Number.isNaN(Date.parse(date))) return null;
    return { date, text: m[0] };
  }
  return null;
}

function findRecurrence(s: string, startDate?: string): { rrule: string; text: string } | null {
  let m = s.match(/\bevery\s+(\d+|one|two|three|four|five|six|eight|twelve)\s+(hours?|minutes?|mins?)\b/);
  if (m) {
    const n = Number(m[1]) || NUMBER_WORDS[m[1]!] || 1;
    if (/^h/.test(m[2]!)) return { rrule: `FREQ=HOURLY;INTERVAL=${n}`, text: m[0] };
    return { rrule: `FREQ=MINUTELY;INTERVAL=${Math.max(15, n)}`, text: m[0] };
  }
  if ((m = s.match(/\bevery hour|hourly\b/))) return { rrule: 'FREQ=HOURLY', text: m[0] };
  if ((m = s.match(/\b(every\s*day|daily|each day|every night|every morning|every evening)\b/))) return { rrule: 'FREQ=DAILY', text: m[0] };
  if ((m = s.match(/\b(every\s+weekday|on weekdays)\b/))) return { rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', text: m[0] };
  if ((m = s.match(/\bevery\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)s?\b/)))
    return { rrule: `FREQ=WEEKLY;BYDAY=${BYDAY[DAYS.indexOf(m[1]!)]}`, text: m[0] };
  if ((m = s.match(/\b(every\s+week|weekly)\b/))) return { rrule: 'FREQ=WEEKLY', text: m[0] };
  if ((m = s.match(/\b(every\s+month|monthly)\b/))) return { rrule: 'FREQ=MONTHLY', text: m[0] };
  if ((m = s.match(/\b(every\s+year|yearly|annually)\b/))) return { rrule: 'FREQ=YEARLY', text: m[0] };
  if (/\b(birthday|anniversary)\b/.test(s) && startDate) return { rrule: 'FREQ=YEARLY', text: '' };
  return null;
}

/** Remove matched phrases and filler to leave a clean title. */
function cleanTitle(original: string, remove: string[]): string {
  let t = original;
  for (const r of remove.filter(Boolean)) t = t.replace(new RegExp(r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ');
  t = t
    .replace(/^\s*(please\s+)?(can you\s+)?(remind me (to|about|that)?|set (a|an)?\s*reminder (to|for)?|create (a|an)?\s*reminder (to|for)?|add (a\s+)?task( to)?|add to my (to-?do|task) list|i need to|i have to|add (a|an)?\s*(event|meeting|appointment)|schedule (a|an)?)\s*/i, '')
    .replace(/\b(at|on|for|by|every|this|next|the)\s*$/i, '')
    .replace(/\s+(at|on|for|by)\s+(?=\s|$)/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '')
    .trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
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
    .split(/\s*(?:[,;]|\.\s+|\band\s+then\b|\bthen\b|\bafter\s+that\b|\bafterwards\b|\balso\b|\bplus\b)\s*/i)
    .flatMap(splitOnAnd)
    .flatMap(splitByVerbs)
    .map((s) => s.replace(/^\s*(?:and|or|i\s+(?:have|need)\s+to|to)\s+/i, '').replace(/[\s,.;:!-]+$/g, '').trim())
    .filter((s) => s.length > 1);
}

export interface ParsedCommands {
  intents: Intent[];
  /** The user also asked to plan that day ("… plan it"). */
  planDate?: string;
}

/**
 * Entry point. Recognises messages that list several to-dos (optionally ending in "plan it") and
 * returns one create_task per item; everything else goes through the single-intent parser.
 */
export function parseCommands(input: string, ctx: ParseContext): ParsedCommands {
  const text = input.trim();
  const s = text.toLowerCase().replace(/[’']/g, "'");
  const single = (): ParsedCommands => ({ intents: [parseCommand(text, ctx)] });
  // Reminders, events and logs have their own phrasing; only to-do lists are split here.
  if (/\bremind|\b(meeting|appointment)\b|\b(drank|slept|woke)\b|\b(diary|journal)\b/.test(s)) return single();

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

  // ---- queries ----
  if (/\bhow much water\b|\bwater (did i|have i)\b/.test(s)) return { intent: 'query_water', date: findDate(s, ctx, 'past')?.date ?? today };
  if (/\b(pending|open|outstanding|remaining) tasks\b|\bwhat (tasks|do i (still )?have to do)\b|\bshow (me )?my tasks\b|\bmy to-?do/.test(s))
    return { intent: 'query_pending_tasks' };
  if (/\bwhat did i do\b|\bhow was my day\b|\bwhat happened\b/.test(s)) return { intent: 'query_day', date: findDate(s, ctx, 'past')?.date ?? today };
  if (/\b(what'?s|what is|show) (on )?(my )?(calendar|schedule|agenda)|\bwhat (events|meetings) do i have\b|\bwhat do i have (on|today|tomorrow)/.test(s))
    return { intent: 'query_events', date: findDate(s, ctx)?.date ?? today };

  // ---- plan my day ----
  if (/\bplan (my|the) day\b|\bplan (today|tomorrow)\b|\bplan my (morning|schedule)\b/.test(s)) return { intent: 'plan_day', date: findDate(s, ctx)?.date ?? today };

  // ---- photo ----
  if (/\b(save|add|upload|attach) (this |a |the )?(picture|photo|pic|image)\b/.test(s)) return { intent: 'attach_photo', date: findDate(s, ctx, 'past')?.date ?? today };

  // "Drink water every two hours", "Stretch every day at 7 AM" → recurring reminder.
  if (!/\bremind/.test(s) && /\bevery\b|\bdaily\b/.test(s) && findRecurrence(s)) return parseCommand(`remind me to ${text}`, ctx);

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
