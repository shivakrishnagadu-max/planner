/**
 * HTTP pipeline for every API Function: authentication, rate limiting, JSON parsing, Zod
 * validation, consistent `{ data }` / `{ error }` envelopes, and safe error reporting.
 */
import { app, type HttpRequest, type HttpResponseInit, type InvocationContext } from '@azure/functions';
import { ZodError, type ZodType } from 'zod';
import { assertSafeConfig } from './config';
import { authenticate, type AuthUser } from './auth';
import { LEGAL_VERSION } from '@lp/shared';
import { badRequest, forbidden, HttpError, tooMany } from './errors';
import { withUser, type Db } from './db';

assertSafeConfig();

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface Ctx {
  req: HttpRequest;
  log: InvocationContext;
  params: Record<string, string>;
  query: URLSearchParams;
  user: AuthUser;
  /** Parse + validate the JSON body. */
  body<T>(schema: ZodType<T>): Promise<T>;
  /** Validate query parameters. */
  queryAs<T>(schema: ZodType<T>): T;
  /** Run in an RLS-scoped transaction as the current user. */
  db<T>(fn: (db: Db) => Promise<T>): Promise<T>;
}

export interface Result {
  status?: number;
  data?: unknown;
  meta?: Record<string, unknown>;
  raw?: HttpResponseInit;
}

// --- rate limiting (per instance, sliding window) ---
const hits = new Map<string, number[]>();
function rateLimit(key: string, limit: number, windowSec: number) {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowSec * 1000);
  if (arr.length >= limit) throw tooMany();
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 10_000) hits.clear();
}

const SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

function json(status: number, body: unknown): HttpResponseInit {
  return { status, headers: SECURITY_HEADERS, body: status === 204 ? undefined : JSON.stringify(body) };
}

function toErrorResponse(err: unknown, log: InvocationContext): HttpResponseInit {
  if (err instanceof HttpError) {
    return json(err.status, { error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err instanceof ZodError) {
    return json(400, {
      error: {
        code: 'VALIDATION_ERROR',
        message: err.issues[0]?.message ?? 'Invalid input',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
  }
  const pgCode = (err as { code?: string })?.code;
  if (pgCode === '23505') return json(409, { error: { code: 'DUPLICATE', message: 'That already exists' } });
  if (pgCode === '23503') return json(400, { error: { code: 'BAD_REFERENCE', message: 'Referenced item not found' } });
  if (pgCode === '23514' || pgCode === '22P02' || pgCode === '22007')
    return json(400, { error: { code: 'BAD_REQUEST', message: 'Invalid value' } });
  log.error('Unhandled error', { name: err instanceof Error ? err.name : 'UnknownError', code: pgCode, ref: log.invocationId });
  return json(500, {
    error: { code: 'INTERNAL', message: 'Something went wrong on our side. Please try again.', details: { ref: log.invocationId } },
  });
}

export interface RouteOptions {
  auth?: boolean;
  rateLimit?: { limit: number; windowSec: number };
}

export function route(
  name: string,
  methods: Method[],
  path: string,
  handler: (ctx: Ctx) => Promise<Result | void>,
  opts: RouteOptions = {},
) {
  app.http(name, {
    methods,
    route: path,
    authLevel: 'anonymous', // auth is enforced here via bearer tokens
    handler: async (req, log) => {
      try {
        const user = opts.auth === false ? (undefined as unknown as AuthUser) : await authenticate(req.headers.get('authorization'));
        const legalExempt = ['meGet', 'meLegalAcceptance', 'meConsentsGet', 'meConsentsPut', 'meExport', 'meDelete'].includes(name);
        if (opts.auth !== false && !legalExempt && user.legalTermsVersion !== LEGAL_VERSION) {
          throw forbidden('Please agree to the current Terms of Service and Privacy Policy to continue');
        }
        const rl = opts.rateLimit ?? { limit: 240, windowSec: 60 };
        rateLimit(`${user?.id ?? req.headers.get('x-forwarded-for') ?? 'anon'}:${name}`, rl.limit, rl.windowSec);
        const query = new URL(req.url).searchParams;
        const ctx: Ctx = {
          req,
          log,
          params: req.params as Record<string, string>,
          query,
          user,
          async body(schema) {
            const length = Number(req.headers.get('content-length') ?? 0);
            if (Number.isFinite(length) && length > 262_144) throw badRequest('Request body is too large');
            let raw: unknown;
            try {
              raw = await req.json();
            } catch {
              throw badRequest('Request body must be valid JSON');
            }
            return schema.parse(raw);
          },
          queryAs(schema) {
            return schema.parse(Object.fromEntries(query.entries()));
          },
          db: (fn) => withUser(user.id, fn),
        };
        const res = (await handler(ctx)) ?? { status: 204 };
        if (res.raw) return res.raw;
        const status = res.status ?? 200;
        return json(status, status === 204 ? undefined : { data: res.data ?? null, ...(res.meta ? { meta: res.meta } : {}) });
      } catch (err) {
        return toErrorResponse(err, log);
      }
    },
  });
}

/** Path param as UUID or 404-safe 400. */
export function uuidParam(ctx: Ctx, key = 'id'): string {
  const v = ctx.params[key] ?? '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) throw badRequest(`Invalid ${key}`);
  return v;
}

export function dateParam(value: string | null | undefined, name = 'date'): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) throw badRequest(`Invalid ${name}`);
  return value;
}
