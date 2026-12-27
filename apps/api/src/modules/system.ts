import { z } from 'zod';
import { DefaultAzureCredential } from '@azure/identity';
import { formatMoney, localDate } from '@lp/shared';
import { route } from '../core/http';
import { config, speechConfigured } from '../core/config';
import { mintDevToken } from '../core/auth';
import { forbidden, notFound, unavailable } from '../core/errors';
import { hasConsent } from '../core/consents';
import { getPool } from '../core/db';

route(
  'health',
  ['GET'],
  'health',
  async () => {
    await getPool().query('SELECT 1');
    return { data: { status: 'ok' } };
  },
  { auth: false, rateLimit: { limit: 60, windowSec: 60 } },
);

/** Local development sign-in. Disabled (404) unless AUTH_MODE=dev outside production. */
const DevLogin = z.object({ email: z.email().max(200), name: z.string().trim().min(1).max(100) });
route(
  'devToken',
  ['POST'],
  'dev/token',
  async (ctx) => {
    if (config.auth.mode !== 'dev' || config.appEnv === 'production') throw notFound('Route');
    const input = await ctx.body(DevLogin);
    return { data: { token: await mintDevToken(input.email, input.name), expiresIn: 12 * 3600 } };
  },
  { auth: false, rateLimit: { limit: 100, windowSec: 60 } }, // the test suites sign in many people
);

/**
 * Azure AI Speech: exchange the backend credential for a 10-minute authorization token the
 * browser SDK can use. The resource key never leaves the server.
 */
let cached: { token: string; at: number } | undefined;
route(
  'speechToken',
  ['GET'],
  'speech/token',
  async (ctx) => {
    if (!(await hasConsent(ctx.user.id, 'voice'))) {
      throw forbidden('Voice consent is off. Turn on Voice dictation in Settings > Privacy choices to use voice.');
    }
    if (!speechConfigured()) throw unavailable('Azure AI Speech is not configured');
    if (cached && Date.now() - cached.at < 8 * 60_000) return { data: { token: cached.token, region: config.speech.region } };
    let res: Response;
    if (config.speech.key) {
      res = await fetch(`https://${config.speech.region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
        method: 'POST',
        headers: { 'Ocp-Apim-Subscription-Key': config.speech.key },
      });
    } else {
      // Managed identity: Entra token → "aad#<resourceId>#<token>" format accepted by the Speech SDK.
      const aad = await new DefaultAzureCredential().getToken('https://cognitiveservices.azure.com/.default');
      cached = { token: `aad#${config.speech.resourceId}#${aad.token}`, at: Date.now() };
      return { data: { token: cached.token, region: config.speech.region } };
    }
    if (!res.ok) throw unavailable('Speech service is unavailable right now');
    cached = { token: await res.text(), at: Date.now() };
    return { data: { token: cached.token, region: config.speech.region } };
  },
  { rateLimit: { limit: 30, windowSec: 60 } },
);

/** Global search across the main record types. */
route('search', ['GET'], 'search', async (ctx) => {
  const q = z.string().trim().min(2).max(100).parse(ctx.query.get('q'));
  const like = `%${q}%`;
  const tz = ctx.user.timezone;
  const data = await ctx.db(async (db) => {
    // A pg client queues these internally and runs them one after another in the same transaction.
    const [events, tasks, reminders, entries, photos, goals, habits, expenses] = await Promise.all([
      db.query<any>('SELECT id, title, start_at FROM calendar_events WHERE title ILIKE $1 OR description ILIKE $1 ORDER BY start_at DESC LIMIT 8', [like]),
      db.query<any>('SELECT id, title, status, due_at FROM tasks WHERE title ILIKE $1 OR description ILIKE $1 ORDER BY created_at DESC LIMIT 8', [like]),
      db.query<any>('SELECT id, title, next_fire_at FROM reminders WHERE title ILIKE $1 ORDER BY created_at DESC LIMIT 6', [like]),
      db.query<any>("SELECT id, content, to_char(entry_date,'YYYY-MM-DD') AS date FROM diary_entries WHERE content ILIKE $1 ORDER BY entry_date DESC LIMIT 8", [like]),
      db.query<any>("SELECT id, caption, to_char(taken_on,'YYYY-MM-DD') AS date FROM photos WHERE caption ILIKE $1 ORDER BY taken_on DESC LIMIT 8", [like]),
      db.query<any>('SELECT id, title, status FROM goals WHERE title ILIKE $1 ORDER BY created_at DESC LIMIT 6', [like]),
      db.query<any>('SELECT id, name FROM habits WHERE name ILIKE $1 LIMIT 6', [like]),
      db.query<any>(
        "SELECT id, description, amount, to_char(spent_date,'YYYY-MM-DD') AS date FROM expenses WHERE description ILIKE $1 OR note ILIKE $1 ORDER BY spent_at DESC LIMIT 8",
        [like],
      ),
    ]);
    const currency = expenses.length ? ((await db.one<{ currency: string | null }>('SELECT currency FROM user_preferences'))?.currency ?? null) : null;
    return [
      ...events.map((e: any) => ({ type: 'event', id: e.id, title: e.title, subtitle: localDate(e.start_at, tz), href: `/calendar?date=${localDate(e.start_at, tz)}&event=${e.id}` })),
      ...tasks.map((t: any) => ({ type: 'task', id: t.id, title: t.title, subtitle: t.status, href: `/tasks?task=${t.id}` })),
      ...reminders.map((r: any) => ({ type: 'reminder', id: r.id, title: r.title, subtitle: r.next_fire_at ? localDate(r.next_fire_at, tz) : 'done', href: `/reminders` })),
      ...entries.map((d: any) => ({ type: 'diary', id: d.id, title: d.content.slice(0, 80), subtitle: d.date, href: `/diary?date=${d.date}` })),
      ...photos.map((p: any) => ({ type: 'photo', id: p.id, title: p.caption ?? 'Photo', subtitle: p.date, href: `/memories?photo=${p.id}` })),
      ...goals.map((g: any) => ({ type: 'goal', id: g.id, title: g.title, subtitle: g.status, href: `/goals` })),
      ...habits.map((h: any) => ({ type: 'habit', id: h.id, title: h.name, subtitle: 'habit', href: `/habits` })),
      ...expenses.map((x: any) => ({
        type: 'expense',
        id: x.id,
        title: x.description,
        subtitle: `${formatMoney(x.amount, currency)} · ${x.date}`,
        href: `/money?tab=expenses&q=${encodeURIComponent(x.description)}`,
      })),
    ];
  });
  return { data };
});
