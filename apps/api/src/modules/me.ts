import { ACCEPTED_LEGAL_VERSIONS, CONSENT_PURPOSES, LEGAL_VERSION, allConsentsGranted, isAcceptedLegalVersion, PreferencesInput, ProfileInput, WIDGET_IDS, nextOccurrence, suggestWaterMl, type ConsentChoices, type DashboardLayout, type Me, type Preferences } from '@lp/shared';
import { z } from 'zod';
import { route } from '../core/http';
import { buildUpdate, camel, camelAll, withSystem, type Db } from '../core/db';
import { aiConfigured, isAdmin, isSupportOperator, speechConfigured, storageConfigured, supportConfigured } from '../core/config';
import { invalidateUserCache } from '../core/auth';
import { deleteBlobsStrict, signedUrl } from '../core/storage';
import { hashIdentifier, recordAudit } from '../core/privacy';
import { unavailable } from '../core/errors';
import { getConsents, setConsents } from '../core/consents';

const DEFAULT_LAYOUT: DashboardLayout = WIDGET_IDS.map((id) => ({ id, visible: true }));

/** Keep stored layouts valid as widgets are added in future releases. */
function normaliseLayout(stored: DashboardLayout | null | undefined): DashboardLayout {
  const seen = new Set<string>();
  const out: DashboardLayout = [];
  for (const w of stored ?? []) {
    if ((WIDGET_IDS as readonly string[]).includes(w.id) && !seen.has(w.id)) {
      seen.add(w.id);
      out.push(w);
    }
  }
  for (const id of WIDGET_IDS) if (!seen.has(id)) out.push({ id, visible: true });
  return out;
}

export async function getPreferences(db: Db, userId: string): Promise<Preferences> {
  const row = await db.one<Record<string, unknown>>('SELECT * FROM user_preferences WHERE user_id = $1', [userId]);
  const p = camel<Record<string, unknown>>(row ?? {});
  const waterGoalAuto = (p.waterGoalAuto as boolean) ?? true;
  let waterGoalMl = (p.waterGoalMl as number) ?? 2500;
  if (waterGoalAuto) {
    // Follows your latest weight (35 ml per kg) until you set a goal yourself.
    const w = await db.one<{ kg: number }>('SELECT weight_kg AS kg FROM weight_logs WHERE user_id = $1 ORDER BY log_date DESC LIMIT 1', [userId]);
    if (w) waterGoalMl = suggestWaterMl(Number(w.kg));
  }
  return {
    theme: (['dusk', 'dusk-dark', 'cars', 'goals', 'sports', 'colourful', 'balloons', 'techie'].includes(p.theme as string)
      ? p.theme
      : 'dusk') as Preferences['theme'],
    dashboardLayout: normaliseLayout(p.dashboardLayout as DashboardLayout),
    waterGoalMl,
    sleepGoalMinutes: (p.sleepGoalMinutes as number) ?? 480,
    dayStart: String(p.dayStart ?? '07:00').slice(0, 5),
    dayEnd: String(p.dayEnd ?? '22:00').slice(0, 5),
    browserNotifications: (p.browserNotifications as boolean) ?? true,
    inAppNotifications: (p.inAppNotifications as boolean) ?? true,
    currency: (p.currency as string | null) ?? null,
    trackWater: (p.trackWater as boolean) ?? false,
    waterGoalAuto,
    glassMl: (p.glassMl as number) ?? 250,
  };
}

route('meGet', ['GET'], 'me', async (ctx) => {
  const data = await ctx.db(async (db): Promise<Me> => {
    const u = await db.one<Record<string, unknown>>(
      'SELECT id, email, display_name, timezone, created_at, legal_terms_version, legal_accepted_at FROM users WHERE id = $1',
      [ctx.user.id],
    );
    return {
      profile: camel(u!),
      preferences: await getPreferences(db, ctx.user.id),
      capabilities: {
        ai: aiConfigured(),
        speech: speechConfigured() ? 'azure' : 'browser',
        storage: storageConfigured(),
        support: supportConfigured(),
        supportTeam: isSupportOperator(ctx.user.externalId),
        admin: isAdmin(ctx.user.externalId),
      },
      consents: await getConsents(db, ctx.user.id),
    };
  });
  return { data };
});

const LegalAcceptanceInput = z.object({ version: z.enum(ACCEPTED_LEGAL_VERSIONS as [string, ...string[]]) });

route('meLegalAcceptance', ['POST'], 'me/legal-acceptance', async (ctx) => {
  const input = await ctx.body(LegalAcceptanceInput);
  const data = await ctx.db(async (db) => {
    const before = await db.one<{ legal_terms_version: string | null }>(
      'SELECT legal_terms_version FROM users WHERE id = $1',
      [ctx.user.id],
    );
    const row = await db.one(
      `UPDATE users
          SET legal_terms_version = $2, legal_accepted_at = now(), updated_at = now()
        WHERE id = $1
        RETURNING id, email, display_name, timezone, created_at, legal_terms_version, legal_accepted_at`,
      [ctx.user.id, LEGAL_VERSION],
    );
    // First acceptance turns every Privacy choice on by default, as the
    // checkbox, Terms and Privacy Policy state. A silent upgrade from a prior
    // accepted version must never override later withdrawals.
    if (!isAcceptedLegalVersion(before?.legal_terms_version)) {
      await setConsents(db, ctx.user.id, allConsentsGranted(), 'signup');
    }
    return camel(row!);
  });
  invalidateUserCache(ctx.user.externalId);
  return { data };
});

route('meConsentsGet', ['GET'], 'me/consents', async (ctx) => {
  const data = await ctx.db((db) => getConsents(db, ctx.user.id));
  return { data };
});

const ConsentInput = z.object({
  consents: z.partialRecord(z.enum(CONSENT_PURPOSES), z.boolean()).refine((v) => Object.keys(v).length > 0, 'Choose at least one consent'),
  source: z.enum(['signup', 'settings', 'api']).default('settings'),
});

route('meConsentsPut', ['PUT'], 'me/consents', async (ctx) => {
  const input = await ctx.body(ConsentInput);
  const data = await ctx.db((db) => setConsents(db, ctx.user.id, input.consents as ConsentChoices, input.source));
  return { data };
});

route('meProfile', ['PUT'], 'me/profile', async (ctx) => {
  const input = await ctx.body(ProfileInput);
  const data = await ctx.db(async (db) => {
    const { sql, values } = buildUpdate(input, { displayName: 'display_name', timezone: 'timezone' }, 2);
    if (sql) await db.query(`UPDATE users SET ${sql} WHERE id = $1`, [ctx.user.id, ...values]);
    if (input.timezone && input.timezone !== ctx.user.timezone) {
      // Recurring reminders fire at local wall-clock times: recompute against the new zone.
      const rows = await db.query<{ id: string; start_at: Date; rrule: string | null }>(
        "SELECT id, start_at, rrule FROM reminders WHERE status = 'active' AND rrule IS NOT NULL",
      );
      for (const r of rows) {
        const next = nextOccurrence({ start: r.start_at, rrule: r.rrule, timeZone: input.timezone, after: new Date() });
        await db.query('UPDATE reminders SET next_fire_at = $2 WHERE id = $1', [r.id, next]);
      }
    }
    return camel(
      (await db.one('SELECT id, email, display_name, timezone, created_at, legal_terms_version, legal_accepted_at FROM users WHERE id = $1', [ctx.user.id]))!,
    );
  });
  invalidateUserCache(ctx.user.externalId);
  return { data };
});

route('mePreferences', ['PUT'], 'me/preferences', async (ctx) => {
  const input = await ctx.body(PreferencesInput);
  const data = await ctx.db(async (db) => {
    const patch: Record<string, unknown> = { ...input };
    // Setting a water goal yourself stops it following your weight.
    if (input.waterGoalMl !== undefined && input.waterGoalAuto === undefined) patch.waterGoalAuto = false;
    if (input.dashboardLayout) patch.dashboardLayout = JSON.stringify(normaliseLayout(input.dashboardLayout));
    const { sql, values } = buildUpdate(
      patch,
      {
        theme: 'theme',
        dashboardLayout: 'dashboard_layout',
        waterGoalMl: 'water_goal_ml',
        sleepGoalMinutes: 'sleep_goal_minutes',
        dayStart: 'day_start',
        dayEnd: 'day_end',
        browserNotifications: 'browser_notifications',
        inAppNotifications: 'in_app_notifications',
        currency: 'currency',
        trackWater: 'track_water',
        waterGoalAuto: 'water_goal_auto',
        glassMl: 'glass_ml',
      },
      2,
    );
    if (sql) await db.query(`UPDATE user_preferences SET ${sql} WHERE user_id = $1`, [ctx.user.id, ...values]);
    return getPreferences(db, ctx.user.id);
  });
  return { data };
});

const EXPORT_TABLES = [
  'user_preferences', 'calendar_events', 'tasks', 'reminders', 'notifications', 'water_logs', 'sleep_logs',
  'mood_entries', 'medicines', 'medicine_logs', 'habits', 'habit_logs', 'photo_events',
  'diary_entries', 'daily_timeline', 'daily_summaries', 'goals', 'goal_milestones',
  'expense_tags', 'expenses', 'expense_tag_links', 'budgets', 'bills', 'daily_checkins', 'activity_logs', 'meal_logs',
  'focus_sessions', 'user_consents', 'user_consent_history', 'user_entitlements', 'body_profiles', 'weight_logs', 'foods', 'food_logs', 'saved_items',
] as const;

/** Explicit column allow-lists for tables carrying internal/provider fields. */
const EXPORT_COLUMNS: Record<string, string> = {
  photos: 'id, content_type, size_bytes, width, height, caption, taken_on, category, pinned, created_at, updated_at',
  billing_orders: 'id, plan, amount_paise, currency, status, founding, paid_at, created_at',
  ai_usage_events: 'feature, model, status, prompt_tokens, completion_tokens, total_tokens, estimated_cost_paise, created_at',
  email_events: 'type, status, subject, sent_at, created_at',
  support_requests: 'id, ref, topic, subject, status, unread, last_message_at, created_at, updated_at',
  support_messages: 'id, request_id, sender, body, created_at',
  whatsapp_subscriptions: 'phone, enabled, send_at, linked_at, created_at, updated_at',
  whatsapp_deliveries: 'send_date, status, attempts, created_at, updated_at',
};
const EXPORT_EXTRA_TABLES = ['photos', 'billing_orders', 'ai_usage_events', 'email_events', 'support_requests', 'support_messages', 'whatsapp_subscriptions', 'whatsapp_deliveries'] as const;

route(
  'meExport',
  ['POST'],
  'me/export',
  async (ctx) => {
    const input = await ctx.body(z.object({ confirm: z.literal('EXPORT') }));
    void input;
    const data = await ctx.db(async (db) => {
      const out: Record<string, unknown> = {
        exportedAt: new Date().toISOString(),
        profile: camel((await db.one('SELECT email, display_name, timezone, created_at, legal_terms_version, legal_accepted_at FROM users WHERE id = $1', [ctx.user.id]))!),
      };
      // Table/column names are fixed allow-lists; RLS scopes every SELECT to this user.
      for (const t of EXPORT_TABLES) {
        const rows = await db.query<Record<string, unknown>>(`SELECT * FROM ${t}`);
        out[t] = camelAll(rows.map(({ user_id: _u, ...rest }) => rest));
      }
      for (const t of EXPORT_EXTRA_TABLES) out[t] = camelAll(await db.query(`SELECT ${EXPORT_COLUMNS[t]} FROM ${t}`));
      // Photo manifest with short-lived signed download URLs (best effort).
      const photos = await db.query<{ id: string; blob_path: string; original_path: string | null; caption: string | null; taken_on: string; content_type: string; size_bytes: number }>(
        'SELECT id, blob_path, original_path, caption, taken_on, content_type, size_bytes FROM photos ORDER BY taken_on',
      );
      out.photoManifest = await Promise.all(
        photos.map(async (ph) => ({
          id: ph.id,
          filename: `${ph.taken_on}-${ph.id}.${ph.content_type.split('/')[1] ?? 'bin'}`,
          caption: ph.caption,
          takenOn: ph.taken_on,
          contentType: ph.content_type,
          sizeBytes: ph.size_bytes,
          downloadUrl: storageConfigured() ? await signedUrl(ph.original_path ?? ph.blob_path).catch(() => null) : null,
          downloadUrlNote: 'Signed URL expires soon; export again if it stops working.',
        })),
      );
      await recordAudit(db, ctx.user.id, 'data_export', { photoCount: photos.length });
      return out;
    });
    return {
      raw: {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Content-Disposition': `attachment; filename="dayvune-export-${new Date().toISOString().slice(0, 10)}.json"`,
          'Cache-Control': 'no-store',
        },
        body: JSON.stringify(data, null, 2),
      },
    };
  },
  { rateLimit: { limit: 5, windowSec: 3600 } },
);

route(
  'meDelete',
  ['DELETE'],
  'me',
  async (ctx) => {
    const confirm = ctx.query.get('confirm');
    if (confirm !== 'DELETE') return { status: 400, data: { message: 'Pass ?confirm=DELETE to delete your account' } };
    const paths = await ctx.db((db) =>
      db.query<{ blob_path: string; thumb_path: string; original_path: string | null }>(
        'SELECT blob_path, thumb_path, original_path FROM photos',
      ),
    );
    try {
      // Abort before DB deletion if photos cannot be deleted: no silent orphans.
      await deleteBlobsStrict(paths.flatMap((p) => [p.blob_path, p.thumb_path, p.original_path]));
    } catch (err) {
      await withSystem((db) => recordAudit(db, ctx.user.id, 'account_delete_failed', { stage: 'photos' })).catch(() => undefined);
      throw unavailable('Your photos could not be deleted, so your account was not deleted. Please try again or contact contact@dayvune.com.');
    }
    await withSystem(async (db) => {
      const u = await db.one<{ email: string | null }>('SELECT email FROM users WHERE id = $1', [ctx.user.id]);
      await db.query(
        `INSERT INTO deleted_accounts (external_id_hash, email_hash) VALUES ($1, $2)
         ON CONFLICT (external_id_hash) DO UPDATE SET deleted_at = now()`,
        [hashIdentifier(ctx.user.externalId), u?.email ? hashIdentifier(u.email) : null],
      );
      await recordAudit(db, ctx.user.id, 'account_deleted', { photoCount: paths.length });
      // Cascades to every user-owned table. Billing/tax records held by
      // Razorpay and in backups follow the retention schedule.
      await db.query('DELETE FROM users WHERE id = $1', [ctx.user.id]);
    });
    invalidateUserCache(ctx.user.externalId);
  },
  { rateLimit: { limit: 3, windowSec: 3600 } },
);
