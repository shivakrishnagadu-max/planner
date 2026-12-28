import { describe, expect, it } from 'vitest';
import { LEGAL_VERSION } from '@lp/shared';
import { cacheUsable, type AuthUser } from '../src/core/auth';
import { legalNotAccepted } from '../src/core/errors';

const user = (legalTermsVersion: string | null): AuthUser => ({
  id: 'u1', externalId: 'e1', timezone: 'UTC', displayName: 'Hasi', legalTermsVersion,
});

describe('legal gate auth cache', () => {
  it('never trusts a cached user who has not accepted current Terms (acceptance on another instance)', () => {
    expect(cacheUsable({ user: user(null), at: Date.now() })).toBe(false);
    expect(cacheUsable({ user: user('2020-01-01'), at: Date.now() })).toBe(false);
  });
  it('uses cache for accepted user within TTL, not after', () => {
    expect(cacheUsable({ user: user(LEGAL_VERSION), at: Date.now() })).toBe(true);
    expect(cacheUsable({ user: user(LEGAL_VERSION), at: Date.now() - 61_000 })).toBe(false);
    expect(cacheUsable(undefined)).toBe(false);
  });
  it('legal rejection carries a distinct code the web app can retry on', () => {
    const e = legalNotAccepted();
    expect(e.status).toBe(403);
    expect(e.code).toBe('LEGAL_NOT_ACCEPTED');
  });
});
