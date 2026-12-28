import { describe, expect, it } from 'vitest';
import {
  ALWAYS_ON_CONSENT_PURPOSES,
  CONSENT_PURPOSE_INFO,
  defaultConsents,
  isAlwaysOnConsentPurpose,
} from './consent';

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
