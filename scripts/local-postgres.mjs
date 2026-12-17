// Local development PostgreSQL (real PostgreSQL binaries via the embedded-postgres package —
// no Docker or admin rights needed). Production uses Azure Database for PostgreSQL Flexible Server.
//
//   npm run dev:db       → starts on port 5433, data in ./.pgdata, Ctrl+C to stop
//
// Creates database `lifeplanner` and a NON-superuser runtime role `lifeplanner_app`, because
// PostgreSQL superusers bypass row-level security — the app must never connect as one.
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = resolve(root, '.pgdata');
const port = Number(process.env.LOCAL_PG_PORT ?? 5433);
const appPassword = process.env.LOCAL_PG_APP_PASSWORD ?? 'lifeplanner_app_local';

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'postgres',
  password: process.env.LOCAL_PG_ADMIN_PASSWORD ?? 'postgres_local',
  port,
  persistent: true,
  // Always UTF-8 (diary text, emoji) regardless of the Windows code page.
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
});

const fresh = !existsSync(resolve(dataDir, 'PG_VERSION'));
if (fresh) await pg.initialise();
await pg.start();

const admin = pg.getPgClient('postgres');
await admin.connect();
const db = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'lifeplanner'");
if (db.rowCount === 0) await admin.query("CREATE DATABASE lifeplanner ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0");
const role = await admin.query("SELECT 1 FROM pg_roles WHERE rolname = 'lifeplanner_app'");
if (role.rowCount === 0) {
  await admin.query(`CREATE ROLE lifeplanner_app LOGIN PASSWORD '${appPassword.replace(/'/g, "''")}' NOSUPERUSER NOBYPASSRLS`);
}
await admin.end();

console.log(`PostgreSQL ready on localhost:${port} (database lifeplanner, app role lifeplanner_app). Ctrl+C to stop.`);

const stop = async () => {
  await pg.stop().catch(() => {});
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
