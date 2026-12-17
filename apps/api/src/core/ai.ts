/**
 * Azure OpenAI access. Prefers managed identity (Entra token); falls back to an API key from
 * Key Vault. Callers must handle `aiConfigured() === false` with a deterministic fallback.
 */
import { AzureOpenAI } from 'openai';
import { DefaultAzureCredential, getBearerTokenProvider } from '@azure/identity';
import { aiConfigured, config } from './config';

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

/** Chat completion that must return a JSON object. Returns null when AI is unavailable or fails. */
export async function chatJson<T = unknown>(system: string, user: string, maxTokens = 800): Promise<T | null> {
  if (!aiConfigured()) return null;
  try {
    const res = await getClient().chat.completions.create({
      model: config.ai.deployment!,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.2,
      max_tokens: maxTokens,
    });
    const text = res.choices[0]?.message?.content;
    return text ? (JSON.parse(text) as T) : null;
  } catch (err) {
    console.warn('Azure OpenAI call failed; using fallback', (err as Error).message);
    return null;
  }
}

export async function chatText(system: string, user: string, maxTokens = 700): Promise<string | null> {
  if (!aiConfigured()) return null;
  try {
    const res = await getClient().chat.completions.create({
      model: config.ai.deployment!,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.6,
      max_tokens: maxTokens,
    });
    return res.choices[0]?.message?.content?.trim() || null;
  } catch (err) {
    console.warn('Azure OpenAI call failed; using fallback', (err as Error).message);
    return null;
  }
}
