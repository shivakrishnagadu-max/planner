/**
 * Centralised API client: attaches the bearer token, unwraps `{ data }` envelopes, and turns
 * `{ error }` responses into ApiError with a friendly message.
 */
import { appConfig } from './config';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

type TokenProvider = () => Promise<string | null>;
let tokenProvider: TokenProvider = async () => null;
let onUnauthorized: () => void = () => {};

export function configureApi(provider: TokenProvider, unauthorized: () => void) {
  tokenProvider = provider;
  onUnauthorized = unauthorized;
}

export interface Envelope<T> {
  data: T;
  meta?: { page?: number; pageSize?: number; total?: number; conflicts?: unknown };
}

async function request<T>(method: string, path: string, body?: unknown, opts: { raw?: boolean } = {}): Promise<Envelope<T>> {
  const token = await tokenProvider();
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined && !(body instanceof FormData)) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`${appConfig.apiBase}${path}`, {
      method,
      headers,
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', "Can't reach the server. Check your connection and try again.");
  }
  if (res.status === 401) {
    onUnauthorized();
    throw new ApiError(401, 'UNAUTHORIZED', 'Please sign in again.');
  }
  if (res.status === 204) return { data: undefined as T };
  if (opts.raw && res.ok) return { data: (await res.blob()) as T };
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const e = json?.error;
    throw new ApiError(res.status, e?.code ?? 'ERROR', e?.message ?? 'Something went wrong.', e?.details);
  }
  return json as Envelope<T>;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path).then((r) => r.data),
  getEnvelope: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}).then((r) => r.data),
  postEnvelope: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body).then((r) => r.data),
  del: (path: string) => request<void>('DELETE', path).then(() => undefined),
  upload: <T>(path: string, form: FormData) => request<T>('POST', path, form).then((r) => r.data),
  blob: (path: string, body?: unknown) => request<Blob>(body === undefined ? 'GET' : 'POST', path, body, { raw: true }).then((r) => r.data),
};

/** Build a query string, skipping empty values. */
export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const p = new URLSearchParams();
  for (const [k, val] of Object.entries(params)) if (val !== undefined && val !== null && val !== '') p.set(k, String(val));
  const s = p.toString();
  return s ? `?${s}` : '';
}
