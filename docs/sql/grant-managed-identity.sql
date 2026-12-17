-- Run ONCE per environment, connected to the `postgres` database as the Entra admin
-- (az login; then psql with an access token as password — see docs/DEPLOYMENT.md).
-- Creates a PostgreSQL role mapped to the Function App's system-assigned managed identity.
-- Replace func-lifeplanner-dev-xxxx with the `functionAppName` Bicep output.

SELECT * FROM pgaadauth_create_principal('func-lifeplanner-dev-xxxx', false, false);

-- Then, from the repo:  APP_DB_ROLE=func-lifeplanner-dev-xxxx npm run db:migrate
-- grants SELECT/INSERT/UPDATE/DELETE only (no DDL, no BYPASSRLS). Row-level security is FORCED,
-- so the app role only ever sees the signed-in user's rows.
