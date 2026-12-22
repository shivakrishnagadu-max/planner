/**
 * Suggest event details from what the user types as the title — keyword rules plus the shared
 * date/time parser. No AI, no network, runs as you type.
 *
 *   "Dentist tomorrow 5pm"        → appointment · health · tomorrow 17:00–18:00
 *   "Mom's birthday"              → birthday · family · all day · every year
 *   "Team standup 10am"           → meeting · work · weekdays · 10:00–10:15
 *   "Goa trip next friday"        → travel · all day · next Friday
 */
import { findDate, findRecurrence, findTime, type ParseContext } from './nlp';

export type EventKindId = 'event' | 'meeting' | 'appointment' | 'birthday' | 'anniversary';
export type EventCategoryId = 'work' | 'personal' | 'family' | 'health' | 'social' | 'travel' | 'other';

export interface EventSuggestion {
  kind?: EventKindId;
  category?: EventCategoryId;
  allDay?: boolean;
  /** RRULE body, or null for "does not repeat" when the title says so. */
  rrule?: string | null;
  /** Local date YYYY-MM-DD. */
  date?: string;
  /** Local start time HH:mm. */
  time?: string;
  durationMin?: number;
  /** The title with the date/time/repeat words taken out (only when any were found). */
  cleanTitle?: string;
  /** The title itself names a date, time or duration (vs. a typical one guessed from a keyword). */
  explicitWhen?: boolean;
}

interface Rule {
  re: RegExp;
  kind?: EventKindId;
  category?: EventCategoryId;
  allDay?: boolean;
  rrule?: string;
  durationMin?: number;
  /** Typical time when none is given (meals). */
  time?: string;
}

// Order matters: the first rule that sets a field wins.
const RULES: Rule[] = [
  { re: /\b(birthday|bday|b'day|b-day)\b/, kind: 'birthday', category: 'family', allDay: true, rrule: 'FREQ=YEARLY' },
  { re: /\banniversary\b/, kind: 'anniversary', category: 'family', allDay: true, rrule: 'FREQ=YEARLY' },
  { re: /\b(stand-?up|stand up|daily scrum)\b/, kind: 'meeting', category: 'work', rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', durationMin: 15 },
  { re: /\b(1:1|1-1|1on1|one on one|sync|catch ?up)\b/, kind: 'meeting', category: 'work', durationMin: 30 },
  { re: /\b(meeting|meet with|interview|review|demo|retro|retrospective|sprint|planning session|scrum|presentation|webinar|workshop|conference|call with|all hands|town hall|client)\b/, kind: 'meeting', category: 'work', durationMin: 60 },
  { re: /\b(doctor|dr\.?|dentist|dental|clinic|hospital|check ?-?up|therapy|therapist|physio|vet|eye test|optician|scan|blood test|vaccin\w*|x-?ray|pediatrician|gyn\w*)\b/, kind: 'appointment', category: 'health', durationMin: 60 },
  { re: /\b(haircut|salon|barber|spa|nails|bank|service cent(er|re)|car service|passport|rto|notary)\b/, kind: 'appointment', category: 'personal', durationMin: 60 },
  { re: /\b(appointment|appt)\b/, kind: 'appointment', durationMin: 60 },
  { re: /\b(flight|fly to|airport)\b/, category: 'travel', durationMin: 120 },
  { re: /\b(trip|vacation|holiday|tour|getaway|road trip|staycation)\b/, category: 'travel', allDay: true },
  { re: /\b(train|bus to|hotel|check-?in|visa)\b/, category: 'travel' },
  { re: /\b(gym|workout|yoga|run|running|jog|swim\w*|cycling|walk|football|cricket|tennis|badminton|basketball|pilates|zumba|marathon|meditat\w*)\b/, category: 'health', durationMin: 60 },
  { re: /\b(school|pick ?up|drop ?off|ptm|parent[- ]teacher|kids?|son|daughter|mom|mum|dad|mother|father|parents|grandma|grandpa|nani|dadi|family|wife|husband|brother|sister)\b/, category: 'family' },
  { re: /\b(wedding|reception|festival|diwali|holi|eid|christmas|new year|pongal|onam|navratri)\b/, category: 'social', allDay: true },
  { re: /\bbreakfast\b/, category: 'social', time: '08:30', durationMin: 60 },
  { re: /\b(lunch|brunch)\b/, category: 'social', time: '13:00', durationMin: 60 },
  { re: /\bdinner\b/, category: 'social', time: '20:00', durationMin: 90 },
  { re: /\b(party|drinks|coffee|movie|cinema|concert|game night|hangout|date night|get ?together|picnic|bbq|play ?date)\b/, category: 'social', durationMin: 120 },
  { re: /\b(deadline|due|submission|launch day|release day)\b/, category: 'work', allDay: true },
  { re: /\b(work|office|project|report|launch|release|deploy|sales|quarterly|standup)\b/, category: 'work' },
  { re: /\b(class|lecture|course|tuition|exam|lesson|practice)\b/, category: 'personal', durationMin: 60 },
  { re: /\b(all[- ]day|whole day|day off|leave|out of office|ooo)\b/, allDay: true },
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "for 2 hours", "for 45 min", "for an hour", "30 mins" → minutes. */
function findDuration(s: string): { minutes: number; text: string } | null {
  const m = s.match(/\b(?:for\s+)?(\d+(?:\.\d+)?|an?|one|two|three|half an?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/);
  if (!m || (!/^for\b/.test(m[0]) && !/\d/.test(m[1]!))) return null;
  const raw = m[1]!;
  const n = raw.startsWith('half') ? 0.5 : Number(raw) || ({ a: 1, an: 1, one: 1, two: 2, three: 3 } as Record<string, number>)[raw] || 1;
  const minutes = Math.round(/^h/.test(m[2]!) ? n * 60 : n);
  return minutes >= 5 && minutes <= 24 * 60 ? { minutes, text: m[0] } : null;
}

export function suggestEvent(title: string, ctx: ParseContext): EventSuggestion {
  const s = title.toLowerCase().replace(/[’']/g, "'");
  if (s.trim().length < 2) return {};
  const out: EventSuggestion = {};
  for (const r of RULES) {
    if (!r.re.test(s)) continue;
    out.kind ??= r.kind;
    out.category ??= r.category;
    if (r.allDay !== undefined) out.allDay ??= r.allDay;
    out.rrule ??= r.rrule;
    out.durationMin ??= r.durationMin;
    out.time ??= r.time;
  }

  const removed: string[] = [];
  const date = findDate(s, ctx, 'future');
  if (date) {
    out.date = date.date;
    removed.push(date.text);
  }
  const rec = findRecurrence(s, out.date);
  if (rec) {
    if (rec.rrule.startsWith('FREQ=HOURLY') || rec.rrule.startsWith('FREQ=MINUTELY')) {
      // Not a calendar pattern — leave repeat alone.
    } else out.rrule = rec.rrule;
    if (rec.text) removed.push(rec.text);
  } else if (/\b(once|one-?off|one time)\b/.test(s)) out.rrule = null;

  const time = findTime(s);
  if (time && !['morning', 'afternoon', 'evening', 'tonight'].includes(time.text)) {
    let hhmm = time.hhmm;
    if (time.ambiguous) {
      // "at 5" on a calendar almost always means 5 PM; "at 9" means 9 AM.
      const h = Number(hhmm.slice(0, 2));
      if (h >= 1 && h <= 7) hhmm = `${String(h + 12).padStart(2, '0')}${hhmm.slice(2)}`;
    }
    out.time = hhmm;
    out.allDay = false;
    removed.push(time.text);
  } else if (time) {
    out.time ??= time.hhmm;
    if (out.allDay === undefined) out.allDay = false;
  }
  const dur = findDuration(s);
  if (dur) {
    out.durationMin = dur.minutes;
    removed.push(dur.text);
  }

  if (date || dur || (time && !['morning', 'afternoon', 'evening', 'tonight'].includes(time.text))) out.explicitWhen = true;
  if (removed.length) {
    let t = title;
    for (const r of removed) t = t.replace(new RegExp(escapeRe(r), 'i'), ' ');
    t = t
      .replace(/\b(at|on|from|for|this|next|every|by)\s*(?=$|[\s,.;-]*$)/gi, '')
      .replace(/\s+(at|on|from|for|by)\s+(?=(at|on|from|for|by)\b|$)/gi, ' ')
      .replace(/\s{2,}/g, ' ')
      .replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '')
      .trim();
    if (t && t.toLowerCase() !== title.trim().toLowerCase()) out.cleanTitle = t.charAt(0).toUpperCase() + t.slice(1);
  }
  return out;
}
