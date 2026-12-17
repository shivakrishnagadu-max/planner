/**
 * PostgreSQL access. Every user request runs in a transaction that sets `app.user_id`, which the
 * RLS policies in 001_init.sql check — so even a query that forgot `WHERE user_id = …` cannot read
 * another user's rows. Background jobs use `withSystem`, which sets `app.system = on`.
 */
import pg from 'pg';
import { DefaultAzureCredential } from '@azure/identity';
import { config } from './config';

// DATE → 'YYYY-MM-DD' strings (never shift through JS Date), bigint/numeric → number.
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));

let pool: pg.Pool | undefined;
let credential: DefaultAzureCredential | undefined;

async function entraPassword(): Promise<string> {
  credential ??= new DefaultAzureCredential();
  const token = await credential.getToken('https://ossrdbms-aad.database.windows.net/.default');
  return token.token;
}

export function getPool(): pg.Pool {
  if (pool) return pool;
  const c = config.db;
  pool = new pg.Pool({
    ...(c.connectionString
      ? { connectionString: c.connectionString }
      : { host: c.host, port: c.port, database: c.database, user: c.user }),
    password: c.useEntra ? entraPassword : c.password,
    ssl: c.ssl ? { rejectUnauthorized: true } : undefined,
    max: c.max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    application_name: 'lifeplanner-api',
  });
  pool.on('error', (err) => console.error('pg pool error', err.message));
  return pool;
}

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
}

function wrap(client: pg.PoolClient): Db {
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      const r = await client.query(sql, params);
      return r.rows as T[];
    },
    async one<T>(sql: string, params: unknown[] = []) {
      const r = await client.query(sql, params);
      return r.rows[0] as T | undefined;
    },
  };
}

async function inTransaction<T>(setup: (c: pg.PoolClient) => Promise<void>, fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await setup(client);
    const result = await fn(wrap(client));
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

/** Run `fn` as `userId` (RLS-scoped). */
export function withUser<T>(userId: string, fn: (db: Db) => Promise<T>): Promise<T> {
  return inTransaction(async (c) => {
    await c.query("SELECT set_config('app.user_id', $1, true)", [userId]);
  }, fn);
}

/** Run `fn` with cross-user access — background jobs and sign-in user lookup only. */
export function withSystem<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return inTransaction(async (c) => {
    await c.query("SELECT set_config('app.system', 'on', true)");
  }, fn);
}

/** snake_case row → camelCase object. */
export function camel<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())] = v;
  return out as T;
}
export const camelAll = <T>(rows: Record<string, unknown>[]) => rows.map((r) => camel<T>(r));

/**
 * Build a parameterised UPDATE SET clause from a validated patch object. Column names come from a
 * fixed allow-list map, never from user input.
 */
export function buildUpdate(
  patch: Record<string, unknown>,
  columns: Record<string, string>,
  startIndex = 1,
): { sql: string; values: unknown[] } {
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, col] of Object.entries(columns)) {
    if (patch[key] === undefined) continue;
    values.push(patch[key]);
    sets.push(`${col} = $${startIndex + values.length - 1}`);
  }
  return { sql: sets.join(', '), values };
}
