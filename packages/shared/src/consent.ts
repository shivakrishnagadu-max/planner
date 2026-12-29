/** DPDP granular consent for optional processing purposes. Default is OFF: no record = not granted. */
export const CONSENT_VERSION = '2026-12-27';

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

export interface ConsentPurposeInfo {
  purpose: ConsentPurpose;
  label: string;
  description: string;
  /** Asked the first time the feature is used, so it is not part of the sign-up checkbox. */
  askedOnFirstUse?: boolean;
}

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
    purpose: 'analytics',
    label: 'Product analytics',
    description:
      'Allow optional product analytics to understand aggregate feature usage and improve Dayvune. Essential security and diagnostic logs are separate.',
  },
  {
    purpose: 'marketing',
    label: 'Marketing messages',
    description:
      'Allow optional marketing messages about Dayvune. Essential account, payment, security and service messages are separate.',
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

export function defaultConsents(): ConsentRecord[] {
  return CONSENT_PURPOSES.map((purpose) => ({
    purpose,
    granted: false,
    version: CONSENT_VERSION,
    source: null,
    grantedAt: null,
    withdrawnAt: null,
    updatedAt: null,
  }));
}
