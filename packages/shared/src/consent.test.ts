import { describe, expect, it } from 'vitest';
import {
  ALWAYS_ON_CONSENT_PURPOSES,
  CONSENT_PURPOSE_INFO,
  CONSENT_VERSION,
  allConsentsGranted,
  defaultConsents,
  isAlwaysOnConsentPurpose,
} from './consent';
import { LEGAL_VERSION } from './legal';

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

  it('defaults grant analytics/marketing and leave other purposes off', () => {
    const byPurpose = Object.fromEntries(defaultConsents().map((c) => [c.purpose, c.granted]));
    expect(byPurpose).toEqual({
      ai_assistant: false,
      ai_diary: false,
      voice: false,
      whatsapp: false,
      analytics: true,
      marketing: true,
      receipt_scan: false,
    });
  });

  it('accepting the Terms does not turn on receipt scanning, which asks on first use', () => {
    expect(allConsentsGranted()).toEqual({ ai_assistant: true, ai_diary: true, voice: true, whatsapp: true, analytics: true, marketing: true });
  });
});
