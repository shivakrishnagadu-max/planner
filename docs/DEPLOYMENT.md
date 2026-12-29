# Deploying My Life Planner to Azure

Two isolated environments, `dev` and `prod`, each in its own resource group, deployed by the same
Bicep template with different parameter files.

## 0. What you need

| Requirement | Why |
|---|---|
| Azure subscription with **Owner**, or **Contributor + User Access Administrator**, on two resource groups | Bicep creates role assignments for the Function App's managed identity |
| Ability to create a **Microsoft Entra External ID** tenant (or an existing one) and app registrations | Customer sign-in |
| **Azure OpenAI** access and quota for a chat model in your region (default `gpt-4.1-mini`, change in params) | Assistant, Plan My Day, summaries (optional — app falls back gracefully) |
| An Entra **group** to administer PostgreSQL | Entra-only database auth |
| Azure CLI ≥ 2.60 with Bicep, Node 22, `psql` (any recent client) | Provisioning and migrations |

## 1. Identity (Entra External ID)

1. Create an External ID tenant (Entra admin center → *External Identities* → *Create tenant*).
2. **API registration** `lifeplanner-api`: *Expose an API* → Application ID URI `api://<api-client-id>`,
   add scope `access_as_user`. Its client id is `entraAudience`.
3. **SPA registration** `lifeplanner-web`: platform *Single-page application*, redirect URIs
   `https://<static-web-app-host>`, `https://www.dayvune.com`, `https://dayvune.com` and
   `http://localhost:5173`. The SPA uses `window.location.origin` as its MSAL redirect URI, so
   every hostname that serves the app needs its exact origin registered here — a missing origin
   makes sign-in bounce back to the login page on that hostname only. Under *API permissions* add
   `lifeplanner-api / access_as_user` and grant admin consent. Under *Token configuration* add the optional
   claim `login_hint` to **ID** tokens: without it, signing out stops at Microsoft's "Pick an account" page.
4. Create a **sign-up and sign-in user flow** (email + password, with self-service password reset) and
   add the SPA app to it.
5. Note the values:
   - `ENTRA_ISSUER` = `https://<tenant-id>.ciamlogin.com/<tenant-id>/v2.0` (External ID tokens use the tenant id as the subdomain; check the `issuer` in `https://<tenant-subdomain>.ciamlogin.com/<tenant-id>/v2.0/.well-known/openid-configuration`)
   - `VITE_ENTRA_AUTHORITY` = `https://<tenant-subdomain>.ciamlogin.com/<tenant-id>`
   - `VITE_API_SCOPE` = `api://<api-client-id>/access_as_user`

## 2. Provision infrastructure

```powershell
az login
```
```powershell
az group create -n rg-lifeplanner-dev -l <region>
```
Fill in `infra/main.dev.bicepparam`, then:
```powershell
az deployment group create -g rg-lifeplanner-dev -n main -f infra/main.bicep -p infra/main.dev.bicepparam
```

Creates: Log Analytics + Application Insights, Storage (identity-only, private `photos`
container, `diary-summaries` queue, soft delete), Key Vault (RBAC), PostgreSQL 17 Flexible Server
(Entra auth only, `pgcrypto`/`pg_trgm` allow-listed), Azure OpenAI + model deployment, AI Speech,
Static Web App, Function App (Flex Consumption, Node 22, system-assigned identity) and every role
assignment it needs. Prod currently uses geo-redundant backups, ZRS storage, blob
versioning, Key Vault purge protection and a 5xx alert.

### Custom domain (dayvune.com)

Attaching a custom domain to the Static Web App is not enough on its own. Two separate
allowlists key off the browser origin, and both must include `https://www.dayvune.com` and
`https://dayvune.com`:

1. **Entra redirect URIs** — in the External ID tenant, App registrations → `lifeplanner-web` →
   Authentication → *Single-page application* (not Web) → add both origins and Save. Without
   this, sign-in on the custom domain returns to the login page without entering the app, while
   the `*.azurestaticapps.net` hostname keeps working.
2. **CORS origins** — the SPA calls the Function App cross-origin, and photo URLs are fetched
   from Blob Storage cross-origin. Set `extraCorsOrigins` in the environment's
   `infra/main.<env>.bicepparam` to `['https://www.dayvune.com', 'https://dayvune.com']`;
   `infra/main.bicep` applies it to both the Function App CORS and the Blob service CORS, on top
   of the Static Web App's default hostname. Without this, sign-in succeeds but API calls fail
   in the browser with “Can't reach the server”. A CORS change made only in the Azure portal
   works until the next infra deployment overwrites it, so keep the parameter file as the source
   of truth.

Redeploy infra after changing `extraCorsOrigins`. Preview first and confirm the only changes are
the Function App and Blob CORS settings before applying:

```powershell
az deployment group what-if -g rg-lifeplanner-dev -n main -f infra/main.bicep -p infra/main.dev.bicepparam
az deployment group create -g rg-lifeplanner-dev -n main -f infra/main.bicep -p infra/main.dev.bicepparam
```

Use the resource group and parameter file of the environment that actually serves the custom
domain (`rg-lifeplanner-prod` + `infra/main.prod.bicepparam` for prod, once its placeholder
values are filled in). This is an incremental deployment: it updates resource configuration in
place and does not delete or recreate the database or app data. Do not run it if the what-if
shows unexpected changes to PostgreSQL, storage or app settings — that means the parameter file
has drifted from what is deployed, and the drift should be reconciled first.

## 3. One-time secrets and database access

Assistant confirmation signing key (stored only in Key Vault):
```powershell
az keyvault secret set --vault-name <keyVaultName> -n assistant-action-secret --value ([guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N'))
```
Give yourself *Key Vault Secrets Officer* on the vault first if the command is denied.

Create the managed-identity database role (as a member of the PostgreSQL Entra admin group):
```powershell
$env:PGPASSWORD = az account get-access-token --resource-type oss-rdbms --query accessToken -o tsv
```
```powershell
psql "host=<postgresHost> dbname=postgres user=<admin-group-name> sslmode=require" -c "SELECT * FROM pgaadauth_create_principal('<functionAppName>', false, false);"
```
Run migrations and grant the app role DML-only access:
```powershell
$env:PGHOST="<postgresHost>"; $env:PGDATABASE="lifeplanner"; $env:MIGRATION_PGUSER="<admin-group-name>"; $env:PG_USE_ENTRA="true"; $env:PGSSLMODE="require"; $env:APP_DB_ROLE="<functionAppName>"; npm run db:migrate
```

## 4. CI/CD (GitHub Actions, OIDC — no stored Azure secrets)

1. Create an Entra app registration (or user-assigned identity) for GitHub with a **federated
   credential** for `repo:<org>/<repo>:environment:dev` (and `:prod`). Grant it *Contributor* on the
   resource group, *Website Contributor* for deployments, and add it to the PostgreSQL admin group so
   the pipeline can migrate.
2. In GitHub → *Settings → Environments* create `dev` and `prod` (add required reviewers to `prod`)
   with variables: `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`,
   `AZURE_RESOURCE_GROUP`, `PG_ADMIN_PRINCIPAL_NAME`, `ENTRA_SPA_CLIENT_ID`, `ENTRA_AUTHORITY`,
   `ENTRA_API_SCOPE`.
3. Turn deploys on: *Settings → Secrets and variables → Actions → Variables* → add the
   repository variable `DEPLOY_ENABLED` = `true`. Until then the workflow only runs the tests.
4. Push to `main` → tests → deploy to `dev`. Run the workflow manually with `prod` to promote.

The workflow is [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml). For this repo the
federated credential subjects are `repo:shivakrishnagadu-max/planner:environment:dev` and
`…:environment:prod`.

The deploy job migrates the database, bundles the API (esbuild) with Linux `sharp`, deploys to Flex
Consumption, builds the SPA with the environment's Entra settings, and publishes it to Static Web Apps.

## 5. Configuration reference (Function App)

| Setting | Source |
|---|---|
| `AzureWebJobsStorage__accountName` | Bicep (identity-based host storage) |
| `APP_ENV`, `AUTH_MODE=entra`, `ENTRA_ISSUER`, `ENTRA_AUDIENCE` | Bicep params |
| `PGHOST`, `PGDATABASE`, `PGUSER` (= Function App name), `PG_USE_ENTRA=true`, `PGSSLMODE=require` | Bicep |
| `STORAGE_ACCOUNT_URL`, `PHOTOS_CONTAINER` | Bicep |
| `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_DEPLOYMENT` | Bicep (empty ⇒ rule-based fallback) |
| `AZURE_SPEECH_REGION`, `AZURE_SPEECH_RESOURCE_ID` | Bicep (empty ⇒ browser speech fallback) |
| `ASSISTANT_ACTION_SECRET` | Key Vault reference |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Key Vault references / app settings (empty ⇒ checkout returns 503) |
| `SUPPORT_OPERATOR_IDS` | Bicep param `supportOperatorIds` (empty ⇒ Help & support shows the email address only) |
| `ADMIN_USER_IDS` | Bicep param `adminUserIds` (empty ⇒ nobody can open the admin view) |

Razorpay webhook: in the Razorpay dashboard add `POST https://<function-app>.azurewebsites.net/api/billing/webhook`
with events `payment.captured` and `order.paid`, and put its secret in `RAZORPAY_WEBHOOK_SECRET`.

AI usage caps/cost tracking: every Azure OpenAI call is recorded in `ai_usage_events`
(tokens + estimated cost) and reserved against a monthly per-plan cap before the call;
at the cap, features fall back to built-in rules/templates. Defaults: Free 20 requests /
₹5 estimated cost, Founding/Base 100 / ₹25, AI Premium 1,000 / ₹150 per month.
Override with `AI_FREE_MONTHLY_REQUESTS`, `AI_FREE_MONTHLY_COST_PAISE`,
`AI_FOUNDING_MONTHLY_REQUESTS`, `AI_FOUNDING_MONTHLY_COST_PAISE`,
`AI_BASE_MONTHLY_REQUESTS`, `AI_BASE_MONTHLY_COST_PAISE`,
`AI_PREMIUM_MONTHLY_REQUESTS`, `AI_PREMIUM_MONTHLY_COST_PAISE` (cost caps in paise).
Estimated-cost rates follow the model that answered (`AI_MODEL_RATES` in
`packages/shared/src/aiUsage.ts`, at ₹95/US$). Override with
`AI_INPUT_PAISE_PER_MILLION` / `AI_OUTPUT_PAISE_PER_MILLION` only if Azure's price
differs. Receipt scans per plan are set in the app: Admin → Limits.

**Model change needed before 2027-04-14**, when Azure retires `gpt-4o-mini` and
`gpt-4.1-mini`. Microsoft's replacement is `gpt-6-luna` (version `2026-09-22`). The API
already supports it: deploy it under the name `gpt-6-luna` in the same Azure OpenAI
resource, set `AZURE_OPENAI_DEPLOYMENT=gpt-6-luna`, test, then change `openAiModel` and
`openAiModelVersion` in `infra/main.*.bicepparam`. Keep the deployment name equal to the
model name, because request settings depend on it.
Usage is visible at `GET /api/billing/ai-usage` and in Settings → AI usage.

Plan emails (payment/renewal completed, renewal reminders 7 days and 1 day before
expiry, expired) are sent via Resend and deduped in `email_events`. They stay
disabled/no-op until `RESEND_API_KEY` and `EMAIL_FROM` are set (verify the sending
domain in Resend first, e.g. `EMAIL_FROM="Dayvune <hello@dayvune.com>"`); optional
`APP_BASE_URL` (default `https://www.dayvune.com`) and `SUPPORT_EMAIL`
(default `dayvunecontact@gmail.com`). A daily timer (03:30 UTC / 09:00 IST) sends
renewal reminders. No SMTP transport is built in.
| `APPLICATIONINSIGHTS_CONNECTION_STRING` | Bicep |

### In-app support

People write from **Help & support** (`/support`); the team answers at `/support/team`. The inbox opens
only for the accounts listed in `SUPPORT_OPERATOR_IDS`:

1. Sign in to Dayvune once with the team account, `dayvunecontact@gmail.com`.
2. In the **External ID** tenant (the one people sign in to), open Entra → Users → that person and copy
   the **Object ID**. Use the id, not the email: an email address isn't proof of who is signed in.
3. Set `param supportOperatorIds = '<object-id>,<object-id>'` in the environment's `.bicepparam` file and
   deploy the infrastructure, or set `SUPPORT_OPERATOR_IDS` on the Function App. If you set it by hand,
   also put it in the `.bicepparam` file, or the next infrastructure deployment clears it.

Operators get an in-app notification for each request that needs an answer. For an email as well, add an
Azure Monitor log alert on `traces | where message has "support.waiting"` (it contains the request number
only, never the message). Deleting an account deletes its support conversations.

### Admin view

`/admin` shows users, plans and expiry, payments, WhatsApp opt-ins, AI use and problems to fix. It is
read-only and opens only for the accounts in `ADMIN_USER_IDS`: Entra object ids, found as above. The list is
separate from `SUPPORT_OPERATOR_IDS`, so someone can answer support without seeing every user and payment.

- It never reads planner content (tasks, events, journal, health, mood, money, photos). Keep it that way.
- Opening someone's page is recorded in `admin_audit` and shown at the bottom of that page.
- Revenue is payments received, by month in India. Refunds made in Razorpay aren't recorded in Dayvune, and
  deleting an account deletes its orders, so use the Razorpay dashboard for accounting.

### 5a. Daily WhatsApp message

Sent through Meta's WhatsApp Cloud API. Until all five settings below exist, the feature stays off:
Settings says it is being set up and nothing is sent.

People must also turn on **WhatsApp reminders** under Settings → Privacy choices. Without that consent nothing
connects or sends, and withdrawing it stops the messages; the number is kept until they disconnect.

1. In [Meta for Developers](https://developers.facebook.com/) create a *Business* app, add **WhatsApp**, verify
   the business and register a phone number that is not already used in the WhatsApp app.
2. In WhatsApp Manager → *Message templates* create `dayvune_good_morning`, language **English** (`en`),
   with this body. It must match `WHATSAPP_TEMPLATE_BODY` in `packages/shared/src/whatsapp.ts`:

   ```text
   Good morning, {{1}}! ☀️

   {{2}}

   📅 Calendar: {{3}}
   ✅ To do: {{4}}
   ⏰ Reminders: {{5}}

   Just say it, and let's plan together 👉 https://www.dayvune.com/

   Reply STOP to turn these messages off.
   ```

   Sample values: `Asha` · `“Well done is better than well said.” — Benjamin Franklin` ·
   `9:30 am Standup • 5 pm Dentist` · `Pay rent • Call mom` · `8 pm Water the plants`.
   Meta decides whether it counts as *Utility* or *Marketing* (the quote and link may make it Marketing),
   which changes the price per message.
3. Create a **system user** token that does not expire, with `whatsapp_business_messaging`.
4. Provide the settings:

   | Setting | Value |
   |---|---|
   | `WHATSAPP_ACCESS_TOKEN` | system user token (Key Vault `whatsapp-access-token`) |
   | `WHATSAPP_APP_SECRET` | Meta app → Settings → Basic (Key Vault `whatsapp-app-secret`) |
   | `WHATSAPP_VERIFY_TOKEN` | any long random string you choose (Key Vault `whatsapp-verify-token`) |
   | `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp → API setup (an id, not the number) |
   | `WHATSAPP_BUSINESS_NUMBER` | the number itself, with country code |
   | `WHATSAPP_TEMPLATE`, `WHATSAPP_TEMPLATE_LANGUAGE` | optional; default `dayvune_good_morning`, `en` |

   With Bicep: add the three secrets to Key Vault, then set `enableWhatsApp`, `whatsAppPhoneNumberId` and
   `whatsAppBusinessNumber` in the environment's `.bicepparam`.
5. Meta app → WhatsApp → Configuration: webhook `https://<function-app>.azurewebsites.net/api/whatsapp/webhook`
   with the same verify token, subscribed to **messages**. Connecting, STOP and START all depend on it.

Problems show up in `whatsapp_deliveries.error` and in the `whatsappMorning` logs.

## 6. Backup & recovery

- **PostgreSQL**: automated backups (7 days dev / 7 days prod currently, geo-redundant in prod). Increase prod retention before paid scale.
  Point-in-time restore creates a new server:
  `az postgres flexible-server restore -g <rg> -n <new-name> --source-server <server> --restore-time <UTC>`.
  Then point `PGHOST` at it (or swap names). Prod HA is currently disabled to control cost; enable it before paid scale if downtime risk requires it.
- **Photos**: blob soft delete (7/30 days) and container soft delete; versioning in prod.
  Recover with `az storage blob undelete` or the portal.
- **Key Vault**: soft delete 90 days (+ purge protection in prod).
- **Users**: self-service JSON export from Settings (`GET /api/me/export`).
- Test a restore at least quarterly; record RPO ≈ 5 min (PITR), RTO ≈ 1 h.

## 7. Monitoring

Application Insights collects requests, dependencies (PostgreSQL, Blob, OpenAI), traces and
exceptions from every Function; failed requests include an `invocationId` that users see as an
error reference. Useful queries: failed requests by operation, `reminderDispatcher` duration,
`diarySummaryWorker` poison messages (`diary-summaries-poison` queue).

## 8. Hardening options for production

- VNet-integrate the Function App and put PostgreSQL, Storage and Key Vault behind private
  endpoints (then remove the `AllowAzureServices` firewall rule and disable public network access).
- Put Azure Front Door + WAF in front of the Static Web App and API.
- Add Web Push (VAPID keys in Key Vault + service worker) for closed-tab notifications.
