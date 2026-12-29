/**
 * Environment configuration. In Azure, secrets arrive as Key Vault references in app settings
 * (@Microsoft.KeyVault(SecretUri=...)), so code only ever reads environment variables.
 */
const env = (k: string, fallback?: string) => {
  const v = process.env[k];
  return v === undefined || v === '' ? fallback : v;
};
const envNumber = (k: string, fallback: number) => {
  const n = Number(env(k));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

/** Comma-separated sign-in ids (Entra object ids). */
const idList = (k: string) => env(k, '')!.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

export type AuthMode = 'entra' | 'dev';

export const config = {
  appEnv: env('APP_ENV', 'development') as 'development' | 'test' | 'production',
  auth: {
    mode: env('AUTH_MODE', 'entra') as AuthMode,
    /** e.g. https://<tenant>.ciamlogin.com/<tenant-id>/v2.0 */
    issuer: env('ENTRA_ISSUER'),
    /** Usually the API app registration's client id (GUID) or api://<id>. */
    audience: env('ENTRA_AUDIENCE'),
    jwksUri: env('ENTRA_JWKS_URI'),
    requiredScope: env('ENTRA_REQUIRED_SCOPE', 'access_as_user'),
    devSecret: env('DEV_AUTH_SECRET'),
  },
  db: {
    connectionString: env('DATABASE_URL'),
    host: env('PGHOST'),
    port: Number(env('PGPORT', '5432')),
    database: env('PGDATABASE', 'lifeplanner'),
    user: env('PGUSER'),
    password: env('PGPASSWORD'),
    /** Use a managed-identity Entra token as the password (Azure). */
    useEntra: env('PG_USE_ENTRA', 'false') === 'true',
    ssl: env('PGSSLMODE', 'disable') !== 'disable',
    max: Number(env('PG_POOL_MAX', '10')),
  },
  storage: {
    connectionString: env('STORAGE_CONNECTION_STRING'),
    accountUrl: env('STORAGE_ACCOUNT_URL'), // https://<acct>.blob.core.windows.net (managed identity)
    photosContainer: env('PHOTOS_CONTAINER', 'photos'),
    sasMinutes: Number(env('PHOTO_SAS_MINUTES', '15')),
  },
  ai: {
    endpoint: env('AZURE_OPENAI_ENDPOINT'),
    apiKey: env('AZURE_OPENAI_API_KEY'),
    deployment: env('AZURE_OPENAI_DEPLOYMENT'),
    apiVersion: env('AZURE_OPENAI_API_VERSION', '2024-10-21'),
    // Paise per 1M tokens. Only needed to override the built-in price list (aiRatesFor in @lp/shared).
    inputPaisePerMillion: env('AI_INPUT_PAISE_PER_MILLION') ? envNumber('AI_INPUT_PAISE_PER_MILLION', 0) : undefined,
    outputPaisePerMillion: env('AI_OUTPUT_PAISE_PER_MILLION') ? envNumber('AI_OUTPUT_PAISE_PER_MILLION', 0) : undefined,
    limits: {
      free: {
        monthlyRequests: envNumber('AI_FREE_MONTHLY_REQUESTS', 20),
        monthlyCostPaise: envNumber('AI_FREE_MONTHLY_COST_PAISE', 500),
      },
      founding: {
        monthlyRequests: envNumber('AI_FOUNDING_MONTHLY_REQUESTS', 100),
        monthlyCostPaise: envNumber('AI_FOUNDING_MONTHLY_COST_PAISE', 2500),
      },
      base: {
        monthlyRequests: envNumber('AI_BASE_MONTHLY_REQUESTS', 100),
        monthlyCostPaise: envNumber('AI_BASE_MONTHLY_COST_PAISE', 2500),
      },
      ai_premium: {
        monthlyRequests: envNumber('AI_PREMIUM_MONTHLY_REQUESTS', 1000),
        monthlyCostPaise: envNumber('AI_PREMIUM_MONTHLY_COST_PAISE', 15000),
      },
    },
  },
  speech: {
    region: env('AZURE_SPEECH_REGION'),
    key: env('AZURE_SPEECH_KEY'),
    /** Resource id + custom domain endpoint for managed-identity token exchange. */
    resourceId: env('AZURE_SPEECH_RESOURCE_ID'),
    endpoint: env('AZURE_SPEECH_ENDPOINT'),
  },
  razorpay: {
    keyId: env('RAZORPAY_KEY_ID'),
    keySecret: env('RAZORPAY_KEY_SECRET'),
    webhookSecret: env('RAZORPAY_WEBHOOK_SECRET'),
  },
  email: {
    // Transactional plan emails stay disabled/no-op until both are set.
    resendApiKey: env('RESEND_API_KEY'),
    from: env('EMAIL_FROM'),
    appBaseUrl: env('APP_BASE_URL', 'https://www.dayvune.com')!.replace(/\/$/, ''),
    supportEmail: env('SUPPORT_EMAIL', 'dayvunecontact@gmail.com')!,
  },
  support: {
    /** Who answers support requests. */
    operatorIds: idList('SUPPORT_OPERATOR_IDS'),
  },
  /** Who can open the admin view: users, payments and plans. */
  adminIds: idList('ADMIN_USER_IDS'),
  whatsapp: {
    accessToken: env('WHATSAPP_ACCESS_TOKEN'),
    phoneNumberId: env('WHATSAPP_PHONE_NUMBER_ID'),
    /** The business number people write to, with country code. */
    businessNumber: env('WHATSAPP_BUSINESS_NUMBER'),
    appSecret: env('WHATSAPP_APP_SECRET'),
    verifyToken: env('WHATSAPP_VERIFY_TOKEN'),
    template: env('WHATSAPP_TEMPLATE', 'dayvune_good_morning')!,
    templateLanguage: env('WHATSAPP_TEMPLATE_LANGUAGE', 'en')!,
    apiBase: env('WHATSAPP_API_BASE', 'https://graph.facebook.com/v26.0')!,
  },
  actionSecret: env('ASSISTANT_ACTION_SECRET') ?? env('DEV_AUTH_SECRET'),
};

export const aiConfigured = () => Boolean(config.ai.endpoint && config.ai.deployment);
export const speechConfigured = () => Boolean(config.speech.region && (config.speech.key || config.speech.resourceId));
export const emailConfigured = () => Boolean(config.email.resendApiKey && config.email.from);
export const razorpayConfigured = () => Boolean(config.razorpay.keyId && config.razorpay.keySecret);
export const supportConfigured = () => config.support.operatorIds.length > 0;
export const isSupportOperator = (externalId: string) => config.support.operatorIds.includes(externalId.toLowerCase());
export const whatsappConfigured = () => {
  const w = config.whatsapp;
  return Boolean(w.accessToken && w.phoneNumberId && w.businessNumber && w.appSecret && w.verifyToken);
};
export const isAdmin = (externalId: string) => config.adminIds.includes(externalId.toLowerCase());
export const storageConfigured = () => Boolean(config.storage.connectionString || config.storage.accountUrl);

/** Fail fast on dangerous combinations. */
export function assertSafeConfig() {
  if (config.appEnv === 'production' && config.auth.mode === 'dev') {
    throw new Error('AUTH_MODE=dev is not allowed when APP_ENV=production');
  }
  if (config.appEnv === 'production' && !config.db.ssl) {
    throw new Error('PGSSLMODE=require is required when APP_ENV=production');
  }
  if (config.auth.mode === 'dev' && (!config.auth.devSecret || config.auth.devSecret.length < 32)) {
    throw new Error('DEV_AUTH_SECRET must be at least 32 characters in dev auth mode');
  }
  if (config.auth.mode === 'entra' && (!config.auth.issuer || !config.auth.audience)) {
    throw new Error('ENTRA_ISSUER and ENTRA_AUDIENCE are required when AUTH_MODE=entra');
  }
  if (!config.actionSecret || config.actionSecret.length < 32) {
    throw new Error('ASSISTANT_ACTION_SECRET must be at least 32 characters');
  }
}
