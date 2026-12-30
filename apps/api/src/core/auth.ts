/**
 * Bearer-token authentication.
 *  - entra: access tokens from Microsoft Entra External ID, verified against the tenant JWKS
 *    (signature, issuer, audience, expiry, required scope).
 *  - dev:   HS256 tokens minted by /api/dev/token for local development only. Refused in production.
 */
import { createRemoteJWKSet, decodeJwt, jwtVerify, SignJWT, type JWTPayload } from 'jose';
import { config } from './config';
import { withSystem } from './db';
import { forbidden, unauthorized } from './errors';
import { isAcceptedLegalVersion } from '@lp/shared';
import { isDeletedAccount } from './privacy';

export interface AuthUser {
  id: string;
  externalId: string;
  timezone: string;
  displayName: string;
  legalTermsVersion: string | null;
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;
const devKey = () => new TextEncoder().encode(config.auth.devSecret ?? '');

function jwksUri(): URL {
  if (config.auth.jwksUri) return new URL(config.auth.jwksUri);
  // CIAM/Entra issuer ".../v2.0" → keys at ".../discovery/v2.0/keys"
  return new URL(config.auth.issuer!.replace(/\/v2\.0\/?$/, '/discovery/v2.0/keys'));
}

async function verify(token: string): Promise<JWTPayload> {
  if (config.auth.mode === 'dev') {
    const { payload } = await jwtVerify(token, devKey(), { issuer: 'lifeplanner-dev', audience: 'lifeplanner-api' });
    return payload;
  }
  jwks ??= createRemoteJWKSet(jwksUri());
  const audiences = [config.auth.audience!, `api://${config.auth.audience}`];
  const { payload } = await jwtVerify(token, jwks, { issuer: config.auth.issuer, audience: audiences });
  const scopes = String(payload.scp ?? '').split(' ');
  if (config.auth.requiredScope && !scopes.includes(config.auth.requiredScope)) {
    logRefusal('missing-scope', token);
    throw unauthorized('Token is missing the required scope');
  }
  return payload;
}

/**
 * Logs why a token was refused, so App Insights (traces) can answer "why can't I sign in?".
 * Only non-personal claims are logged (issuer, audience, version, scopes, expiry) — never the token, subject or email.
 */
function logRefusal(reason: string, token?: string, err?: unknown) {
  let claims: Record<string, unknown> = {};
  if (token) {
    try {
      const c = decodeJwt(token);
      claims = { iss: c.iss, aud: c.aud, ver: c.ver, scp: c.scp, exp: c.exp ? new Date(c.exp * 1000).toISOString() : undefined };
    } catch {
      claims = { malformed: true };
    }
  }
  const e = err as { code?: string; claim?: string; message?: string } | undefined;
  console.warn(
    `auth.refused ${JSON.stringify({ reason, code: e?.code, claim: e?.claim, error: e?.message?.slice(0, 200), expected: { iss: config.auth.issuer, aud: config.auth.audience, scp: config.auth.requiredScope }, got: claims })}`,
  );
}

// Small per-instance cache so sign-in upserts don't run on every request.
const cache = new Map<string, { user: AuthUser; at: number }>();
const CACHE_MS = 60_000;
/**
 * A cached user who has not accepted the current Terms must never be trusted: acceptance
 * invalidates only the Function instance that handled it, so other instances would keep
 * rejecting an already-accepted user (legal banner in Settings, plan fails to load) until
 * the cache expired. Re-reading from the DB resolves it immediately.
 */
export const cacheUsable = (hit: { user: AuthUser; at: number } | undefined, now = Date.now()) =>
  !!hit && now - hit.at < CACHE_MS && isAcceptedLegalVersion(hit.user.legalTermsVersion);
export const invalidateUserCache = (externalId?: string) => (externalId ? cache.delete(externalId) : cache.clear());

export async function authenticate(authorization: string | null): Promise<AuthUser> {
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    logRefusal(authorization ? 'not-bearer' : 'no-token');
    throw unauthorized();
  }
  let payload: JWTPayload;
  try {
    payload = await verify(token);
  } catch (e) {
    if (e instanceof Error && 'status' in e) throw e;
    logRefusal('invalid-token', token, e);
    throw unauthorized('Your session has expired — please sign in again');
  }
  const externalId = String(payload.oid ?? payload.sub ?? '');
  if (!externalId) {
    logRefusal('no-subject', token);
    throw unauthorized('Token has no subject');
  }

  const hit = cache.get(externalId);
  if (cacheUsable(hit)) return hit!.user;

  const email = (payload.email ?? payload.preferred_username ?? (payload.emails as string[] | undefined)?.[0]) as
    | string
    | undefined;
  const name = (payload.name as string | undefined) ?? email?.split('@')[0] ?? 'Friend';
  const existing = await withSystem((db) => db.one('SELECT id FROM users WHERE external_id = $1', [externalId]));
  if (!existing && (await isDeletedAccount(externalId))) {
    logRefusal('deleted-account', token);
    throw forbidden('This account was deleted. Contact contact@dayvune.com if you want to return to Dayvune.');
  }
  const user = await withSystem(async (db) => {
    const row = await db.one<{ id: string; timezone: string; display_name: string; legal_terms_version: string | null }>(
      `INSERT INTO users (external_id, email, display_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (external_id) DO UPDATE SET email = COALESCE(EXCLUDED.email, users.email)
       RETURNING id, timezone, display_name, legal_terms_version`,
      [externalId, email ?? null, name.slice(0, 100)],
    );
    await db.query('INSERT INTO user_preferences (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [row!.id]);
    return { id: row!.id, externalId, timezone: row!.timezone, displayName: row!.display_name, legalTermsVersion: row!.legal_terms_version };
  });
  cache.set(externalId, { user, at: Date.now() });
  return user;
}

/** Dev-only token minting. */
export async function mintDevToken(email: string, name: string): Promise<string> {
  return new SignJWT({ email, name })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(`dev:${email.toLowerCase()}`)
    .setIssuer('lifeplanner-dev')
    .setAudience('lifeplanner-api')
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(devKey());
}
