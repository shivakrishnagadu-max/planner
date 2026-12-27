/**
 * Background work.
 *  - reminderDispatcher (timer, every minute): fires due reminders server-side, so reminders do
 *    not depend on an open browser tab.
 *  - whatsappMorning (timer, every minute): sends each good-morning message at its local time.
 *  - nightlyDiary (timer, hourly): for users whose local time is 23:xx, enqueue today's diary
 *    summary. Hourly + per-user zone handles every time zone (including DST) without per-user timers.
 *  - diarySummaryWorker (Storage Queue): generates one summary per message; the Functions runtime
 *    retries failures and moves poison messages to diary-summaries-poison.
 */
import { app, output } from '@azure/functions';
import { z } from 'zod';
import { CONSENT_VERSION, localDate, toWallClock } from '@lp/shared';
import { withSystem, withUser } from '../core/db';
import { dispatchDueReminders } from '../modules/notifications';
import { generateForUser } from '../modules/diary';
import { sendRenewalReminders } from '../core/email';
import { dispatchMorningMessages } from '../modules/whatsapp';
import { purgeTransientData } from '../core/privacy';

const QUEUE = 'diary-summaries';
const queueOutput = output.storageQueue({ queueName: QUEUE, connection: 'AzureWebJobsStorage' });

app.timer('reminderDispatcher', {
  schedule: '0 */1 * * * *',
  runOnStartup: false,
  handler: async (_timer, ctx) => {
    const sent = await withSystem((db) => dispatchDueReminders(db));
    if (sent) ctx.log(`Dispatched ${sent} reminder notification(s)`);
  },
});

app.timer('whatsappMorning', {
  schedule: '15 */1 * * * *',
  runOnStartup: false,
  handler: async (_timer, ctx) => {
    const { sent, errors } = await dispatchMorningMessages();
    if (sent) ctx.log(`Sent ${sent} WhatsApp good morning message(s)`);
    for (const e of errors) ctx.error('WhatsApp good morning not sent:', e);
  },
});

app.timer('nightlyDiary', {
  schedule: '0 30 * * * *',
  extraOutputs: [queueOutput],
  handler: async (_timer, ctx) => {
    const now = new Date();
    // Only queue users who granted ai_diary consent (current version); worker is also AI-gated.
    const users = await withSystem((db) =>
      db.query<{ id: string; timezone: string }>(
        `SELECT u.id, u.timezone FROM users u
           JOIN user_consents c ON c.user_id = u.id
          WHERE c.purpose = 'ai_diary' AND c.granted AND c.version = $1`,
        [CONSENT_VERSION],
      ),
    );
    const messages = users
      .filter((u) => toWallClock(now, u.timezone).hour === 23)
      .map((u) => ({ userId: u.id, date: localDate(now, u.timezone), timezone: u.timezone }));
    if (messages.length) {
      ctx.extraOutputs.set(queueOutput, messages);
      ctx.log(`Queued ${messages.length} diary summaries`);
    }
  },
});

const Message = z.object({ userId: z.uuid(), date: z.iso.date(), timezone: z.string() });

app.storageQueue('diarySummaryWorker', {
  queueName: QUEUE,
  connection: 'AzureWebJobsStorage',
  handler: async (msg, ctx) => {
    const m = Message.parse(typeof msg === 'string' ? JSON.parse(msg) : msg);
    const result = await withUser(m.userId, (db) => generateForUser(db, m.userId, m.date, m.timezone));
    ctx.log(result ? `Summary ready for ${m.date}` : `Nothing recorded on ${m.date}; skipped`);
  },
});

app.timer('planRenewalReminders', {
  schedule: '0 30 3 * * *', // daily 03:30 UTC = 09:00 IST
  runOnStartup: false,
  handler: async (_timer, ctx) => {
    const sent = await sendRenewalReminders();
    if (sent) ctx.log(`Sent ${sent} plan renewal email(s)`);
  },
});

app.timer('retentionPurge', {
  schedule: '0 45 3 * * 0', // weekly Sun 03:45 UTC
  runOnStartup: false,
  handler: async (_timer, ctx) => {
    const counts = await purgeTransientData();
    ctx.log(`Retention purge: ${JSON.stringify(counts)}`);
  },
});
