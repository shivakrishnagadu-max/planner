/**
 * Minimal, ordered SQL migration runner. Each file in /migrations runs once, inside a
 * transaction, and is recorded in schema_migrations with its checksum. Run as the database
 * admin; the app's runtime role only receives DML grants (see APP_DB_ROLE).
 *
 *   npm run db:migrate
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { DefaultAzureCredential } from '@azure/identity';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'migrations');

async function main() {
  const useEntra = process.env.PG_USE_ENTRA === 'true';
  const entraToken = useEntra
    ? (await new DefaultAzureCredential().getToken('https://ossrdbms-aad.database.windows.net/.default')).token
    : undefined;
  const client = new pg.Client({
    connectionString: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL,
    ...(process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL
      ? {}
      : {
          host: process.env.PGHOST,
          port: Number(process.env.PGPORT ?? 5432),
          database: process.env.PGDATABASE,
          user: process.env.MIGRATION_PGUSER ?? process.env.PGUSER,
          password: useEntra ? entraToken : (process.env.MIGRATION_PGPASSWORD ?? process.env.PGPASSWORD),
          ssl: process.env.PGSSLMODE && process.env.PGSSLMODE !== 'disable' ? { rejectUnauthorized: true } : undefined,
        }),
  });
  await client.connect();
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
  const applied = new Map(
    (await client.query<{ name: string; checksum: string }>('SELECT name, checksum FROM schema_migrations')).rows.map((r) => [
      r.name,
      r.checksum,
    ]),
  );
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = readFileSync(join(dir, file), 'utf8');
    // Hash with LF line endings so a Windows checkout (core.autocrlf) matches what was applied.
    const checksum = createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');
    if (applied.has(file)) {
      if (applied.get(file) !== checksum) throw new Error(`Migration ${file} was modified after being applied`);
      continue;
    }
    process.stdout.write(`Applying ${file} … `);
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [file, checksum]);
      await client.query('COMMIT');
      console.log('ok');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    }
  }

  const role = process.env.APP_DB_ROLE;
  if (role) {
    if (!/^[a-zA-Z0-9_\-]+$/.test(role)) throw new Error('APP_DB_ROLE has invalid characters');
    const r = `"${role}"`;
    const existing = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role]);
    if (existing.rowCount === 0 && useEntra && process.env.PGHOST) {
      const admin = new pg.Client({
        host: process.env.PGHOST,
        port: Number(process.env.PGPORT ?? 5432),
        database: 'postgres',
        user: process.env.MIGRATION_PGUSER ?? process.env.PGUSER,
        password: entraToken,
        ssl: process.env.PGSSLMODE && process.env.PGSSLMODE !== 'disable' ? { rejectUnauthorized: true } : undefined,
      });
      await admin.connect();
      try {
        await admin.query('SELECT * FROM pgaadauth_create_principal($1, false, false)', [role]);
        console.log(`Created database principal ${role}`);
      } finally {
        await admin.end();
      }
    }
    await client.query(`GRANT USAGE ON SCHEMA public TO ${r}`);
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${r}`);
    await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${r}`);
    await client.query(`REVOKE ALL ON schema_migrations FROM ${r}`);
    console.log(`Granted DML privileges to ${role}`);
  }
  await client.end();
  console.log('Migrations complete');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
