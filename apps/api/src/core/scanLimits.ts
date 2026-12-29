/** Monthly receipt scans per plan. Set in Admin → Limits; the defaults apply until then. */
import { DEFAULT_SCAN_LIMITS, ScanLimits } from '@lp/shared';
import type { Db } from './db';

export async function getScanLimits(db: Db): Promise<ScanLimits> {
  const row = await db.one<{ value: unknown }>("SELECT value FROM app_settings WHERE key = 'scan_limits'");
  const saved = ScanLimits.safeParse(row?.value);
  return saved.success ? saved.data : DEFAULT_SCAN_LIMITS;
}

/** A scan that failed on our side is not counted. */
export async function countScans(db: Db, userId: string, start: Date, end: Date): Promise<number> {
  const row = await db.one<{ n: number }>(
    `SELECT count(*)::int AS n FROM ai_usage_events
     WHERE user_id = $1 AND feature = 'receipt_scan' AND status IN ('pending', 'success') AND created_at >= $2 AND created_at < $3`,
    [userId, start, end],
  );
  return row?.n ?? 0;
}
