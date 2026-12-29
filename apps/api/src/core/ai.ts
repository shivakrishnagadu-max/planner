/**
 * Azure OpenAI access. Prefers managed identity (Entra token); falls back to an API key from
 * Key Vault. Callers must handle `aiConfigured() === false` with a deterministic fallback.
 * Every call is reserved against the user's monthly AI cap first and recorded
 * in ai_usage_events with token usage + estimated cost (see aiUsage.ts).
 * When the cap is reached this returns null, so existing fallbacks apply.
 * All calls pass through aiGuardrails.ts: input screening, untrusted-data
 * wrapping, a fixed safety system suffix, output validation, redacted logs.
 */
import OpenAI, { AzureOpenAI } from 'openai';
import { DefaultAzureCredential, getBearerTokenProvider } from '@azure/identity';
import { aiConfigured, config } from './config';
import { completeAiUsage, failAiUsage, reserveAiUsage, type AiFeature } from './aiUsage';
import { hasConsent } from './consents';
import type { ConsentPurpose } from '@lp/shared';
import {
  AI_GUARDRAIL_SYSTEM_SUFFIX,
  checkAiInput,
  clampMaxTokens,
  redactForLog,
  validateAiJsonOutput,
  validateAiTextOutput,
  wrapUntrustedUserContent,
} from './aiGuardrails';

let client: OpenAI | undefined;

/**
 * gpt-5.1 and later think before answering unless told not to, take no temperature, name the output
 * limit differently and use Azure's v1 address. Dayvune's requests are short extractions, so
 * thinking is off: it would add cost and waiting.
 */
export const isNewerModel = (name: string | undefined) => /^gpt-(5\.\d|[6-9])/.test(name ?? '');

export function modelParams(deployment: string | undefined, json: boolean, maxTokens: number) {
  return isNewerModel(deployment)
    ? { reasoning_effort: 'none' as const, max_completion_tokens: maxTokens }
    : { temperature: json ? 0.2 : 0.4, max_tokens: maxTokens };
}

function getClient(): OpenAI {
  if (client) return client;
  if (isNewerModel(config.ai.deployment)) {
    client = new OpenAI({
      baseURL: `${config.ai.endpoint!.replace(/\/+$/, '')}/openai/v1/`,
      apiKey: config.ai.apiKey ?? getBearerTokenProvider(new DefaultAzureCredential(), 'https://ai.azure.com/.default'),
      timeout: 30_000,
      maxRetries: 2,
    });
    return client;
  }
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
  receipt_scan: 'receipt_scan',
};

type Outcome = { ok: true; text: string } | { ok: false; reason: 'unavailable' | 'blocked' | 'consent' | 'limit' | 'failed' };
const no = (reason: Extract<Outcome, { ok: false }>['reason']): Outcome => ({ ok: false, reason });

async function trackedChat(system: string, user: string, opts: AiCallOptions, json: boolean, image?: string): Promise<Outcome> {
  if (!aiConfigured()) return no('unavailable');
  // Guardrail input screen: oversized or secret-bearing content never leaves
  // Dayvune and does not consume the user's AI cap; caller fallback applies.
  const input = checkAiInput(opts.feature, user);
  if (!input.ok) {
    console.warn('AI input blocked by guardrails; using fallback', { feature: opts.feature, reason: input.reason });
    return no('blocked');
  }
  // DPDP consent gate: no consent = no Azure OpenAI call and no usage reservation.
  if (!(await hasConsent(opts.userId, FEATURE_CONSENT[opts.feature]))) return no('consent');
  let reservation;
  try {
    reservation = await reserveAiUsage(opts.userId, opts.feature);
  } catch (err) {
    console.warn('AI usage reservation failed; using fallback', redactForLog(err));
    return no('failed');
  }
  if (!reservation) return no('limit'); // monthly cap reached — caller fallback applies
  try {
    const text = wrapUntrustedUserContent(opts.feature, user);
    const res = await getClient().chat.completions.create({
      model: config.ai.deployment!,
      messages: [
        { role: 'system', content: system + AI_GUARDRAIL_SYSTEM_SUFFIX },
        { role: 'user', content: image ? [{ type: 'text', text }, { type: 'image_url', image_url: { url: image, detail: 'high' } }] : text },
      ],
      ...(json ? { response_format: { type: 'json_object' as const } } : {}),
      ...modelParams(config.ai.deployment, json, clampMaxTokens(opts.feature, opts.maxTokens)),
    });
    await completeAiUsage(reservation, {
      promptTokens: res.usage?.prompt_tokens,
      completionTokens: res.usage?.completion_tokens,
      totalTokens: res.usage?.total_tokens,
      model: res.model,
    }).catch((err) => console.warn('AI usage recording failed', redactForLog(err)));
    const answer = res.choices[0]?.message?.content;
    return answer ? { ok: true, text: answer } : no('failed');
  } catch (err) {
    await failAiUsage(reservation, err);
    console.warn('Azure OpenAI call failed; using fallback', redactForLog(err));
    return no('failed');
  }
}

/** Chat completion that must return a JSON object. Returns null when AI is unavailable, capped, or fails. */
export async function chatJson<T = unknown>(system: string, user: string, opts: AiCallOptions): Promise<T | null> {
  const res = await trackedChat(system, user, opts, true);
  if (!res.ok) return null;
  try {
    return validateAiJsonOutput(JSON.parse(res.text) as T);
  } catch {
    return null;
  }
}

export async function chatText(system: string, user: string, opts: AiCallOptions): Promise<string | null> {
  const res = await trackedChat(system, user, opts, false);
  return validateAiTextOutput(res.ok ? res.text : null);
}

/**
 * Read one picture into a JSON object. `image` is a data URL that the caller has already re-encoded.
 * Unlike the text helpers this says why it failed, because the screen has to tell the person.
 */
export async function readImageJson(
  system: string,
  user: string,
  image: string,
  opts: AiCallOptions,
): Promise<{ ok: true; value: unknown } | { ok: false; reason: 'unavailable' | 'consent' | 'limit' | 'failed' }> {
  const res = await trackedChat(system, user, opts, true, image);
  if (!res.ok) return { ok: false, reason: res.reason === 'blocked' ? 'failed' : res.reason };
  try {
    const value = validateAiJsonOutput(JSON.parse(res.text) as unknown);
    return value ? { ok: true, value } : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
