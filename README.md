# My Life Planner 🎈

A colourful, intelligent personal life companion: calendar, tasks, reminders, health & habit
tracking, photo memories, goals, and a **Daily Auto Diary** that writes itself from what you
actually record — with a voice/text AI assistant on every screen. Built on **Microsoft Azure**.

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, shadcn-style primitives, Framer Motion, TanStack Query, Zustand, React Hook Form + Zod, Lucide |
| API | Azure Functions (Node 22, programming model v4, TypeScript) |
| Database | Azure Database for PostgreSQL Flexible Server (row-level security) |
| Files | Azure Blob Storage (private container, short-lived SAS) |
| AI | Azure OpenAI (intent extraction, Plan My Day, diary summaries) · Azure AI Speech |
| Auth | Microsoft Entra External ID (MSAL) |
| Background | Timer-triggered Functions + Azure Storage Queues |
| Ops | Bicep, GitHub Actions (OIDC), Application Insights, Key Vault, managed identity |

See **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for the design and **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** to deploy to Azure.

## Repository layout

```
life-planner/
  packages/shared   Zod contracts, types, DST-safe recurrence, habit streaks, day planner
  apps/api          Azure Functions app (src/core, src/modules/*, src/assistant, src/jobs, migrations/)
  apps/web          React SPA (src/app shell, src/features/*, src/themes, src/components)
  infra             Bicep (main.bicep + dev/prod parameters)
  scripts           local PostgreSQL runner
  docs              architecture, deployment, SQL helpers
```

## Run locally (Windows, macOS, Linux — no Docker or admin rights needed)

Prerequisites: **Node.js 22+**. Everything else installs as npm dev dependencies: a real PostgreSQL
binary (`embedded-postgres`), Azurite (Azure Storage emulator) and Azure Functions Core Tools.

```powershell
cd life-planner
npm install
```
npm 11+ may hold back install scripts; approve the ones the stack needs:
```powershell
npm install-scripts approve azure-functions-core-tools esbuild @embedded-postgres/windows-x64
```
```powershell
npm rebuild azure-functions-core-tools esbuild @embedded-postgres/windows-x64
```

Create `apps/api/local.settings.json` from `apps/api/local.settings.example.json` and put two
random 48-character strings in `DEV_AUTH_SECRET` and `ASSISTANT_ACTION_SECRET`.

Then, in four terminals:

```powershell
npm run dev:db        # PostgreSQL on :5433 (data in .pgdata/)
```
```powershell
npm run dev:storage   # Azurite blob/queue emulator
```
```powershell
$env:MIGRATION_DATABASE_URL="postgres://postgres:postgres_local@localhost:5433/lifeplanner"; $env:APP_DB_ROLE="lifeplanner_app"; npm run db:migrate; npm run dev:api
```
```powershell
npm run dev:web       # http://localhost:5173
```

Local mode uses a **development sign-in** (name + email). It is refused by the API when
`APP_ENV=production`. Without Azure OpenAI / Speech credentials the app still works and says so:
the assistant uses a deterministic rule parser, summaries use a factual template, and voice uses
the browser's speech recognition where available. Add `AZURE_OPENAI_*` / `AZURE_SPEECH_*` to
`local.settings.json` to use the Azure services locally.

## Tests

| Suite | Command | Covers |
|---|---|---|
| Shared unit | `npm test --workspace packages/shared` | DST-safe recurrence, timezone day ranges, streaks, planner, schemas |
| Assistant parser | `npx vitest run test/rules.test.ts --root apps/api` | every example command, clarifying questions |
| API integration | `$env:API_URL="http://localhost:7071/api"; npx vitest run test/integration.test.ts --root apps/api` | live HTTP: auth, events + conflicts, recurring reminders, water/sleep, habits, photo upload + content validation, diary + corrections + regeneration, historical diary, assistant confirm/replay/duplicates, Plan My Day, **user isolation**, server-side reminder firing |
| Web components | `npm test --workspace apps/web` | themes, UI primitives, API client, date helpers |
| End-to-end | `npm run test:e2e` (backend running) | sign in → dashboard, task persistence, water → diary, assistant reminder, theme persistence, isolation, mobile layout |

CI (`.github/workflows/life-planner.yml`) runs all of these against PostgreSQL 17 + Azurite + the
Functions host on every PR.

## Key behaviours

- **Diary is derived, never duplicated.** The timeline is computed from source records at read time
  and labelled *Auto-recorded*; journal entries are *Your entry*; summaries are *AI summary* or
  *Auto summary*. Hiding or relabelling an item stores a correction, not a copy. Deleting a record
  removes it from the diary. Summaries know when they are out of date.
- **AI can't write to the database directly.** It may only pick one of a fixed set of intents.
  Parameters are validated with Zod, important actions need your confirmation via a signed one-time
  token, duplicates are flagged, and execution goes through the same services as the UI.
- **Plan My Day never moves calendar events.** It proposes time slots for tasks; nothing is saved
  until you approve, and the plan is re-validated against your calendar at save time.
- **Reminders run on the server** (timer Function, every minute, idempotent), so they don't depend on
  an open tab.

## Notification limitations (please read)

Reminders always fire server-side and land in the in-app 🔔 inbox. A system notification on your
device is shown **while the app is open in a browser tab** and permission is granted. With all tabs
closed, no OS pop-up appears (that would need Web Push + a service worker, listed as a follow-up).
Focus / Do Not Disturb modes and battery savers can delay or hide notifications. Don't rely on the
app as the only reminder for time-critical medication.

## Security summary

Entra-issued JWTs are validated on every request (signature, issuer, audience, scope). Row-level
security is forced on every user table. Runtime DB role has DML only. Inputs are Zod-validated, and
text is rendered as text (never HTML). Uploads are verified by decoding the image, re-encoded, and
stripped of EXIF/GPS. Photos live in a private container behind 15-minute SAS URLs. Endpoints are
rate-limited, internal errors are never exposed, all Azure access uses managed identity, and secrets
live in Key Vault. Data export (`GET /api/me/export`) and full account deletion are built in.
