/**
 * The daily WhatsApp good-morning message. Outside a 24-hour reply window WhatsApp only delivers
 * pre-approved templates, so the fixed text below must match the template approved in Meta
 * (docs/DEPLOYMENT.md §5a) and only the five variables change from day to day.
 */
import { z } from 'zod';
import { HHmm } from './schemas';
import { localTime } from './time';

export const DAYVUNE_URL = 'https://www.dayvune.com/';

export const WHATSAPP_TEMPLATE_BODY = `Good morning, {{1}}! ☀️

{{2}}

📅 Calendar: {{3}}
✅ To do: {{4}}
⏰ Reminders: {{5}}

Just say it, and let's plan together 👉 ${DAYVUNE_URL}

Reply STOP to turn these messages off.`;

export const WhatsAppSettingsInput = z.object({ enabled: z.boolean().optional(), sendAt: HHmm.optional() });
export type WhatsAppSettingsInput = z.infer<typeof WhatsAppSettingsInput>;

export interface WhatsAppStatus {
  /** The server has WhatsApp credentials. */
  configured: boolean;
  /** The daily message is part of the paid plans. */
  entitled: boolean;
  /** The "whatsapp" privacy choice is on. Without it nothing connects or sends. */
  consented: boolean;
  connected: boolean;
  /** e.g. "•••• 3210"; null when WhatsApp did not share the number. */
  phoneHint: string | null;
  enabled: boolean;
  /** Local HH:mm. */
  sendAt: string;
  lastDelivery: { date: string; status: 'sending' | 'retry' | 'sent' | 'delivered' | 'failed' } | null;
}

export interface WhatsAppLink {
  /** Opens WhatsApp with the code typed in; sending it proves the number is yours. */
  url: string;
  expiresAt: string;
}

export interface MorningDigest {
  name: string;
  quote: { text: string; author: string };
  timeZone: string;
  events: { title: string; start: string; allDay: boolean }[];
  tasks: { title: string; overdue: boolean }[];
  reminders: { title: string; at: string }[];
}

const MAX_ITEMS = 5;
/** Keeps the whole message under WhatsApp's 1,024-character body limit. */
const MAX_LIST = 200;

/** Template variables may not contain new lines, tabs or runs of spaces. */
export function templateText(value: string, max: number): string {
  const chars = [...value.replace(/\s+/g, ' ').trim()];
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('').trimEnd()}…`;
}

function clock(iso: string, timeZone: string): string {
  const [h, m] = localTime(new Date(iso), timeZone).split(':').map(Number) as [number, number];
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}

function list(items: string[], empty: string): string {
  if (!items.length) return empty;
  const shown: string[] = [];
  let used = 0;
  for (const raw of items.slice(0, MAX_ITEMS)) {
    const item = templateText(raw, 60);
    const length = [...item].length + 3;
    if (used + length > MAX_LIST) break;
    shown.push(item);
    used += length;
  }
  const more = items.length - shown.length;
  return shown.join(' • ') + (more ? ` • +${more} more` : '');
}

/** The five template variables, in order. */
export function morningVariables(d: MorningDigest): string[] {
  return [
    templateText(d.name, 40) || 'friend',
    templateText(`“${d.quote.text}” — ${d.quote.author}`, 180),
    list(d.events.map((e) => (e.allDay ? `${e.title} (all day)` : `${clock(e.start, d.timeZone)} ${e.title}`)), 'Nothing booked, the day is yours'),
    list(d.tasks.map((t) => (t.overdue ? `${t.title} (carried over)` : t.title)), 'Nothing due, pick one small win'),
    list(d.reminders.map((r) => `${clock(r.at, d.timeZone)} ${r.title}`), 'None today'),
  ];
}

/** The message as it reads in WhatsApp. */
export function renderMorningMessage(variables: string[]): string {
  return WHATSAPP_TEMPLATE_BODY.replace(/\{\{(\d)\}\}/g, (_, n: string) => variables[Number(n) - 1] ?? '');
}
