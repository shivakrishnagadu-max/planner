/**
 * Granular consent. Accepting the current Terms/Privacy version grants every purpose
 * by default (see Terms section 9 / Privacy section 6). `analytics`/`marketing` are
 * always on under the Terms: reads always report them granted and withdrawal attempts
 * are coerced back to granted. The other purposes are withdrawable in Settings; no
 * user_consents row, or an older consent version, = not granted for those. Current
 * state is kept in user_consents; every change is appended to user_consent_history as
 * evidence (purpose, granted/withdrawn, version, source, time).
 */
import {
  CONSENT_PURPOSES,
  CONSENT_VERSION,
  defaultConsents,
  isAlwaysOnConsentPurpose,
  type ConsentChoices,
  type ConsentPurpose,
  type ConsentRecord,
  type ConsentSource,
} from '@lp/shared';
import { withUser, type Db } from './db';

interface ConsentRow {
  purpose: ConsentPurpose;
  granted: boolean;
  version: string;
  source: ConsentSource;
  granted_at: Date | string | null;
  withdrawn_at: Date | string | null;
  updated_at: Date | string;
}

const iso = (v: Date | string | null | undefined): string | null =>
  v ? new Date(v).toISOString() : null;

export async function getConsents(db: Db, userId: string): Promise<ConsentRecord[]> {
  const rows = await db.query<ConsentRow>(
    `SELECT purpose, granted, version, source, granted_at, withdrawn_at, updated_at
       FROM user_consents WHERE user_id = $1`,
    [userId],
  );
  const byPurpose = new Map(rows.map((r) => [r.purpose, r]));
  return defaultConsents().map((d) => {
    const r = byPurpose.get(d.purpose);
    if (!r) return d;
    if (isAlwaysOnConsentPurpose(d.purpose)) {
      // Always on under the Terms, even if an older record says withdrawn.
      return {
        purpose: r.purpose,
        granted: true,
        version: CONSENT_VERSION,
        source: r.source,
        grantedAt: iso(r.granted_at),
        withdrawnAt: null,
        updatedAt: iso(r.updated_at),
      };
    }
    return {
      purpose: r.purpose,
      granted: r.granted,
      version: r.version,
      source: r.source,
      grantedAt: iso(r.granted_at),
      withdrawnAt: iso(r.withdrawn_at),
      updatedAt: iso(r.updated_at),
    };
  });
}

export async function setConsents(
  db: Db,
  userId: string,
  choices: ConsentChoices,
  source: ConsentSource,
): Promise<ConsentRecord[]> {
  for (const purpose of CONSENT_PURPOSES) {
    const choice = choices[purpose];
    if (choice === undefined) continue;
    // Always-on purposes cannot be turned off; a withdrawal attempt stays granted.
    const granted = isAlwaysOnConsentPurpose(purpose) ? true : choice;
    const existing = await db.one<{ granted: boolean; version: string }>(
      'SELECT granted, version FROM user_consents WHERE user_id = $1 AND purpose = $2',
      [userId, purpose],
    );
    await db.query(
      `INSERT INTO user_consents (user_id, purpose, granted, version, source, granted_at, withdrawn_at)
       VALUES ($1, $2, $3, $4, $5, CASE WHEN $3 THEN now() END, CASE WHEN $3 THEN NULL ELSE now() END)
       ON CONFLICT (user_id, purpose) DO UPDATE SET
         granted = EXCLUDED.granted,
         version = EXCLUDED.version,
         source = EXCLUDED.source,
         granted_at = CASE WHEN EXCLUDED.granted THEN now() ELSE user_consents.granted_at END,
         withdrawn_at = CASE WHEN EXCLUDED.granted THEN NULL ELSE now() END`,
      [userId, purpose, granted, CONSENT_VERSION, source],
    );
    // Evidence: record first choice and every actual grant/withdraw change.
    if (!existing || existing.granted !== granted || existing.version !== CONSENT_VERSION) {
      await db.query(
        `INSERT INTO user_consent_history (user_id, purpose, granted, version, source)
         VALUES ($1, $2, $3, $4, $5)`,
        [userId, purpose, granted, CONSENT_VERSION, source],
      );
    }
  }
  return getConsents(db, userId);
}

/** SQL condition: the user in `userColumn` currently consents to `purpose`. For queries across users. */
export const consentSql = (userColumn: string, purpose: ConsentPurpose) =>
  isAlwaysOnConsentPurpose(purpose)
    ? 'TRUE'
    : `EXISTS (SELECT 1 FROM user_consents uc WHERE uc.user_id = ${userColumn} AND uc.purpose = '${purpose}' AND uc.granted AND uc.version = '${CONSENT_VERSION}')`;

/** Fail closed: any error or missing row means consent is not granted. */
export async function hasConsent(userId: string, purpose: ConsentPurpose): Promise<boolean> {
  if (isAlwaysOnConsentPurpose(purpose)) return true;
  try {
    return await withUser(userId, async (db) => {
      const row = await db.one<{ granted: boolean; version: string }>(
        'SELECT granted, version FROM user_consents WHERE user_id = $1 AND purpose = $2',
        [userId, purpose],
      );
      return Boolean(row?.granted && row.version === CONSENT_VERSION);
    });
  } catch (err) {
    console.warn('Consent check failed; treating as not granted', (err as Error).message);
    return false;
  }
}
