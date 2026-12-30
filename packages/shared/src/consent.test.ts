import { describe, expect, it } from 'vitest';
import {
  ALWAYS_ON_CONSENT_PURPOSES,
  CONSENT_PURPOSE_INFO,
  CONSENT_VERSION,
  defaultConsents,
  isAlwaysOnConsentPurpose,
} from './consent';
import { LEGAL_VERSION, isAcceptedLegalVersion } from './legal';

describe('always-on consent purposes', () => {
  it('analytics and marketing are always on and have no toggle', () => {
    expect([...ALWAYS_ON_CONSENT_PURPOSES]).toEqual(['analytics', 'marketing']);
    expect(isAlwaysOnConsentPurpose('analytics')).toBe(true);
    expect(isAlwaysOnConsentPurpose('marketing')).toBe(true);
    expect(isAlwaysOnConsentPurpose('ai_assistant')).toBe(false);
    // Settings switches are rendered from CONSENT_PURPOSE_INFO.
    expect(CONSENT_PURPOSE_INFO.map((i) => i.purpose)).not.toContain('analytics');
    expect(CONSENT_PURPOSE_INFO.map((i) => i.purpose)).not.toContain('marketing');
  });

  it('legal/consent version is past 2026-12-28 so existing users re-accept and get defaults on', () => {
    // Privacy-on wording changed after some users accepted 2026-12-28; without a
    // bump they never re-accept and the grant-on-acceptance never runs for them.
    expect(LEGAL_VERSION).not.toBe('2026-12-28');
    expect(CONSENT_VERSION).toBe(LEGAL_VERSION);
  });

  it('acceptance of current or prior same-Terms version is recognised (no repeat gate)', () => {
    expect(isAcceptedLegalVersion(LEGAL_VERSION)).toBe(true);
    expect(isAcceptedLegalVersion('2026-12-28')).toBe(true);
    expect(isAcceptedLegalVersion(null)).toBe(false);
    expect(isAcceptedLegalVersion(undefined)).toBe(false);
    expect(isAcceptedLegalVersion('2020-01-01')).toBe(false);
  });

  it('defaults grant analytics/marketing and leave other purposes off', () => {
    const byPurpose = Object.fromEntries(defaultConsents().map((c) => [c.purpose, c.granted]));
    expect(byPurpose).toEqual({
      ai_assistant: false,
      ai_diary: false,
      voice: false,
      whatsapp: false,
      analytics: true,
      marketing: true,
    });
  });
});
