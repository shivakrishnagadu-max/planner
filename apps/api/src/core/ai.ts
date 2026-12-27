/**
 * Azure OpenAI access. Prefers managed identity (Entra token); falls back to an API key from
 * Key Vault. Callers must handle `aiConfigured() === false` with a deterministic fallback.
 * Every call is reserved against the user's monthly AI cap first and recorded
 * in ai_usage_events with token usage + estimated cost (see aiUsage.ts).
 * When the cap is reached this returns null, so existing fallbacks apply.
 */
import { AzureOpenAI } from 'openai';
import { DefaultAzureCredential, getBearerTokenProvider } from '@azure/identity';
import { aiConfigured, config } from './config';
import { completeAiUsage, failAiUsage, reserveAiUsage, type AiFeature } from './aiUsage';
import { hasConsent } from './consents';
import type { ConsentPurpose } from '@lp/shared';

let client: AzureOpenAI | undefined;

function getClient(): AzureOpenAI {
  if (client) return client;
  const base = { endpoint: config.ai.endpoint!, deployment: config.ai.deployment!, apiVersion: config.ai.apiVersion! };
  client = config.ai.apiKey
    ? new AzureOpenAI({ ...base, apiKey: config.ai.apiKey, timeout: 30_000, maxRetries: 2 })
    : new AzureOpenAI({
        ...base,
        azureADTokenProvider: getBearerTokenProvider(new DefaultAzureCredential(), 'https://cognitiveservices.azure.com/.default'),
        timeout: 30_000,
        maxRetries: 2,
      });
  return client;
}

export { aiConfigured };
export type { AiFeature };

export interface AiCallOptions {
  userId: string;
  feature: AiFeature;
  maxTokens?: number;
}

const FEATURE_CONSENT: Record<AiFeature, ConsentPurpose> = {
  assistant: 'ai_assistant',
  plan_my_day: 'ai_assistant',
  food_estimate: 'ai_assistant',
  diary_summary: 'ai_diary',
  tiny_step: 'ai_assistant',
};

async function trackedChat(system: string, user: string, opts: AiCallOptions, json: boolean): Promise<string | null> {
  if (!aiConfigured()) return null;
  // DPDP consent gate: no consent = no Azure OpenAI call and no usage reservation.
  if (!(await hasConsent(opts.userId, FEATURE_CONSENT[opts.feature]))) return null;
  let reservation;
  try {
    reservation = await reserveAiUsage(opts.userId, opts.feature);
  } catch (err) {
    console.warn('AI usage reservation failed; using fallback', (err as Error).message);
    return null;
  }
  if (!reservation) return null; // monthly cap reached — caller fallback applies
  try {
    const res = await getClient().chat.completions.create({
      model: config.ai.deployment!,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      ...(json ? { response_format: { type: 'json_object' as const } } : {}),
      temperature: json ? 0.2 : 0.6,
      max_tokens: opts.maxTokens ?? (json ? 800 : 700),
    });
    await completeAiUsage(reservation, {
      promptTokens: res.usage?.prompt_tokens,
      completionTokens: res.usage?.completion_tokens,
      totalTokens: res.usage?.total_tokens,
      model: res.model,
    }).catch((err) => console.warn('AI usage recording failed', (err as Error).message));
    return res.choices[0]?.message?.content ?? null;
  } catch (err) {
    await failAiUsage(reservation, err);
    console.warn('Azure OpenAI call failed; using fallback', (err as Error).message);
    return null;
  }
}

/** Chat completion that must return a JSON object. Returns null when AI is unavailable, capped, or fails. */
export async function chatJson<T = unknown>(system: string, user: string, opts: AiCallOptions): Promise<T | null> {
  const text = await trackedChat(system, user, opts, true);
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export async function chatText(system: string, user: string, opts: AiCallOptions): Promise<string | null> {
  const text = await trackedChat(system, user, opts, false);
  return text?.trim() || null;
}
