/** Privacy helpers: deletion tombstones, audit events, retention purge. */
import { createHash } from 'node:crypto';
import { withSystem, type Db } from './db';

export const hashIdentifier = (value: string) =>
  createHash('sha256').update(value.trim().toLowerCase()).digest('hex');

export async function isDeletedAccount(externalId: string): Promise<boolean> {
  const row = await withSystem((db) =>
    db.one('SELECT 1 AS x FROM deleted_accounts WHERE external_id_hash = $1', [hashIdentifier(externalId)]),
  ).catch(() => null); // pre-migration DBs must not break sign-in
  return Boolean(row);
}

export async function recordAudit(
  db: Db,
  userId: string | null,
  eventType: 'data_export' | 'account_deleted' | 'account_delete_failed',
  metadata: Record<string, unknown> = {},
) {
  await db.query('INSERT INTO audit_events (user_id, event_type, metadata) VALUES ($1, $2, $3)', [
    userId,
    eventType,
    JSON.stringify(metadata),
  ]);
}

/**
 * Retention purge for clearly transient data only (see docs/privacy/
 * retention-erasure-schedule.md). Consent history and billing records are
 * deliberately NOT purged here: evidence/tax retention periods are a
 * lawyer/accountant decision.
 */
export async function purgeTransientData(): Promise<Record<string, number>> {
  return withSystem(async (db) => {
    const counts: Record<string, number> = {};
    const run = async (key: string, sql: string) => {
      const rows = await db.query(sql);
      counts[key] = rows.length;
    };
    await run('notifications', "DELETE FROM notifications WHERE read_at IS NOT NULL AND read_at < now() - interval '180 days' RETURNING id");
    await run('aiUsageEvents', "DELETE FROM ai_usage_events WHERE created_at < now() - interval '13 months' RETURNING id");
    await run('emailEvents', "DELETE FROM email_events WHERE created_at < now() - interval '13 months' RETURNING id");
    return counts;
  });
}
