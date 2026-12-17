/**
 * Bearer-token authentication.
 *  - entra: access tokens from Microsoft Entra External ID, verified against the tenant JWKS
 *    (signature, issuer, audience, expiry, required scope).
 *  - dev:   HS256 tokens minted by /api/dev/token for local development only. Refused in production.
 */
import { createRemoteJWKSet, jwtVerify, SignJWT, type JWTPayload } from 'jose';
import { config } from './config';
import { withSystem } from './db';
import { unauthorized } from './errors';

export interface AuthUser {
  id: string;
  externalId: string;
  timezone: string;
  displayName: string;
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
    throw unauthorized('Token is missing the required scope');
  }
  return payload;
}

// Small per-instance cache so sign-in upserts don't run on every request.
const cache = new Map<string, { user: AuthUser; at: number }>();
const CACHE_MS = 60_000;
export const invalidateUserCache = (externalId?: string) => (externalId ? cache.delete(externalId) : cache.clear());

export async function authenticate(authorization: string | null): Promise<AuthUser> {
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) throw unauthorized();
  let payload: JWTPayload;
  try {
    payload = await verify(token);
  } catch (e) {
    if (e instanceof Error && 'status' in e) throw e;
    throw unauthorized('Your session has expired — please sign in again');
  }
  const externalId = String(payload.oid ?? payload.sub ?? '');
  if (!externalId) throw unauthorized('Token has no subject');

  const hit = cache.get(externalId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.user;

  const email = (payload.email ?? payload.preferred_username ?? (payload.emails as string[] | undefined)?.[0]) as
    | string
    | undefined;
  const name = (payload.name as string | undefined) ?? email?.split('@')[0] ?? 'Friend';
  const user = await withSystem(async (db) => {
    const row = await db.one<{ id: string; timezone: string; display_name: string }>(
      `INSERT INTO users (external_id, email, display_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (external_id) DO UPDATE SET email = COALESCE(EXCLUDED.email, users.email)
       RETURNING id, timezone, display_name`,
      [externalId, email ?? null, name.slice(0, 100)],
    );
    await db.query('INSERT INTO user_preferences (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [row!.id]);
    return { id: row!.id, externalId, timezone: row!.timezone, displayName: row!.display_name };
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
