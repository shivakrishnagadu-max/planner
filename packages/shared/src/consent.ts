/**
 * Granular consent for processing purposes. Accepting the Terms at sign-up (or a new
 * legal version) grants every purpose by default, as stated in the Terms and Privacy
 * Policy, except `receipt_scan`, which asks the first time it is used. `analytics` and `marketing` are always on under the Terms (no Settings
 * switch, withdrawal attempts are not applied); the other purposes stay individually
 * withdrawable in Settings. No record, or an older consent version, = not granted
 * (other than the always-on purposes) until acceptance.
 */
export const CONSENT_VERSION = '2026-12-28.1'; // matches LEGAL_VERSION; see legal.ts

export const CONSENT_PURPOSES = [
  'ai_assistant',
  'ai_diary',
  'voice',
  'whatsapp',
  'analytics',
  'marketing',
  'receipt_scan',
] as const;

export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

/** Purposes that are always on under the Terms: no toggle, cannot be turned off in Settings. */
export const ALWAYS_ON_CONSENT_PURPOSES = ['analytics', 'marketing'] as const;

export function isAlwaysOnConsentPurpose(purpose: ConsentPurpose): boolean {
  return (ALWAYS_ON_CONSENT_PURPOSES as readonly string[]).includes(purpose);
}

export interface ConsentPurposeInfo {
  purpose: ConsentPurpose;
  label: string;
  description: string;
  /** Asked the first time the feature is used, so it is not part of the sign-up checkbox. */
  askedOnFirstUse?: boolean;
}

/** Toggleable purposes only — always-on purposes (analytics, marketing) have no switch. */
export const CONSENT_PURPOSE_INFO: ConsentPurposeInfo[] = [
  {
    purpose: 'ai_assistant',
    label: 'AI assistant, Plan My Day and food estimates',
    description:
      'Allow Azure OpenAI to process the requests and planner context needed for the assistant, Plan My Day and food estimates. Off means deterministic/non-AI fallbacks are used.',
  },
  {
    purpose: 'ai_diary',
    label: 'AI Auto Diary and diary summaries',
    description:
      'Allow Azure OpenAI to process journal and timeline records to generate diary summaries, including the nightly Auto Diary job. Off stops AI diary generation.',
  },
  {
    purpose: 'voice',
    label: 'Voice dictation',
    description:
      'Allow voice audio to be processed by Azure Speech, or by your browser vendor if browser speech recognition is used. Off blocks Azure Speech tokens and voice dictation in Dayvune.',
  },
  {
    purpose: 'whatsapp',
    label: 'WhatsApp reminders',
    description:
      'Allow Meta WhatsApp Business Platform to deliver reminders to a mobile number you provide when WhatsApp reminders launch. A mobile number and reminder setup are still required.',
  },
  {
    purpose: 'receipt_scan',
    label: 'Receipt scanning',
    description:
      'Allow Azure OpenAI to read the receipt pictures you scan or share, which can show names, phone numbers or card digits. Dayvune does not keep the picture. Off means you add expenses by hand.',
    askedOnFirstUse: true,
  },
];

export type ConsentSource = 'signup' | 'settings' | 'api';

export interface ConsentRecord {
  purpose: ConsentPurpose;
  granted: boolean;
  version: string;
  source: ConsentSource | null;
  grantedAt: string | null;
  withdrawnAt: string | null;
  updatedAt: string | null;
}

export type ConsentChoices = Partial<Record<ConsentPurpose, boolean>>;

/**
 * Recorded when a user accepts the current Terms/Privacy version: every purpose except those asked
 * on first use, whose own answer is kept as it is.
 */
export function allConsentsGranted(): ConsentChoices {
  const asked = CONSENT_PURPOSE_INFO.filter((i) => i.askedOnFirstUse).map((i) => i.purpose);
  return Object.fromEntries(CONSENT_PURPOSES.filter((p) => !asked.includes(p)).map((p) => [p, true]));
}

export function defaultConsents(): ConsentRecord[] {
  return CONSENT_PURPOSES.map((purpose) => ({
    purpose,
    granted: isAlwaysOnConsentPurpose(purpose),
    version: CONSENT_VERSION,
    source: null,
    grantedAt: null,
    withdrawnAt: null,
    updatedAt: null,
  }));
}
