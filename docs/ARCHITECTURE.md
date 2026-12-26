# My Life Planner – Architecture

## 1. Current project assessment (Phase 1)

The host repository (`my-project`) contains a **Python research agent** (Claude + Gemini
fact-checking, an MCP verifier server). It shares nothing with a life-planner: no web UI, no
database, no auth, no Azure code. Nothing is reusable, and nothing there is replaced — the planner
lives in its own self-contained monorepo folder, `life-planner/`, so the research agent keeps
working untouched.

Machine state at start: no Node.js, Azure CLI, Functions Core Tools, PostgreSQL or Docker.
Node.js LTS was installed portably (user folder, checksum-verified); Functions Core Tools,
Azurite (Azure Storage emulator) and an embedded PostgreSQL are installed as npm dev
dependencies, so local development needs **no admin rights and no Docker**.

## 2. Azure architecture

```
 Browser (React SPA, PWA-ready)
   │  MSAL (Entra External ID)  ──►  access token (JWT)
   ▼
 Azure Static Web Apps (frontend hosting, global CDN)
   │  HTTPS + Bearer token
   ▼
 Azure Functions (Flex Consumption, Node 22, TypeScript)  ── system-assigned managed identity
   ├─ HTTP triggers  /api/*          (domain modules)
   ├─ Timer: reminder-dispatcher     (every minute)
   ├─ Timer: nightly-diary           (hourly; per-user local 23:30)
   └─ Queue: diary-summary           (Storage Queue, async AI summaries)
        │
        ├──► Azure Database for PostgreSQL Flexible Server   (source of truth, RLS)
        ├──► Azure Blob Storage  (private `photos` container, user-delegation SAS, 15 min)
        ├──► Azure Storage Queues (same account)
        ├──► Azure OpenAI         (intent extraction, Plan My Day, diary summaries)
        ├──► Azure AI Speech      (short-lived token issued to browser for STT)
        ├──► Azure Key Vault      (secrets referenced from app settings)
        └──► Application Insights (logs, traces, failures)
```

### Significant choices

| Decision | Why |
|---|---|
| **SWA (frontend) + standalone Function App** | SWA *managed* functions cannot run timer/queue triggers, which reminders and the nightly diary need. A standalone Function App on Flex Consumption keeps it serverless and cheap. |
| **Storage Queues, not Service Bus** | One async workload (AI summaries) with modest volume; the Functions storage account already exists. Service Bus adds cost without clear value. |
| **Diary computed from source records** | The timeline is a SQL `UNION` over events, tasks, logs, photos, etc. at read time. No second copy means no drift, deletes propagate automatically, and nothing can be fabricated. `daily_timeline` only stores user **corrections** (hide / relabel) keyed by `(source_type, source_id)`. |
| **Row-Level Security in PostgreSQL** | Every request runs inside a transaction with `set_config('app.user_id', …)`; `FORCE ROW LEVEL SECURITY` policies isolate users even if an API bug forgets a `WHERE user_id`. |
| **Recurrence via RFC 5545 RRULE, expanded in wall-clock time** | Rules expand in "floating" local time, then each occurrence converts to UTC in the user's IANA zone, so "9 PM daily" stays 9 PM across DST changes. |
| **Reminder delivery server-side** | The timer function computes `next_fire_at`, writes `notification_jobs` (unique per reminder+time, so no duplicates) and in-app notifications. The browser polls and shows OS notifications when permission is granted. |
| **AI never touches SQL** | The model can only return one intent from a fixed list with typed params. The backend validates them with Zod and runs them through the same domain services as the UI. Write intents return a preview that the user must confirm. |
| **Deterministic Plan My Day core** | Free slots and conflict checks are computed in code. The AI only proposes an order and rationale, and the code rejects any proposal that overlaps an event. The result is a proposal; saving requires explicit approval, and calendar events are never modified. |

## 3. Azure resources

| Resource | SKU (dev → prod) | Purpose |
|---|---|---|
| Resource group ×2 | – | `rg-lifeplanner-dev`, `rg-lifeplanner-prod` |
| Static Web App | Free → Standard | Frontend |
| Function App + plan | Flex Consumption (FC1) | API + background jobs |
| Storage account | Standard LRS → ZRS | Functions host, `photos` container, queues |
| PostgreSQL Flexible Server | B1ms → GP D2ds_v5, PG 17 | Database (Entra auth enabled) |
| Azure OpenAI | S0 + `gpt-4.1-mini` (or available) deployment | Assistant, diary |
| Azure AI Speech | F0 → S0 | Speech-to-text |
| Key Vault | Standard, RBAC mode | Secrets |
| Log Analytics + App Insights | Pay-as-you-go | Monitoring |
| Entra External ID tenant | – | Customer identity (sign-up/sign-in, password reset) |

## 4. Configuration dependencies / permissions needed

1. **Subscription role:** `Contributor` + `User Access Administrator` (or `Owner`) on the
   resource groups, so the Bicep can assign roles to the Function App's managed identity.
2. **Entra External ID tenant**: create the tenant, register an SPA app (redirect URIs) and an
   API app exposing scope `api://<api-client-id>/access_as_user`, plus a sign-up/sign-in user flow.
   Tenant creation cannot be done from Bicep.
3. **Azure OpenAI access** in the subscription with a chat model deployment quota.
4. **PostgreSQL Entra admin**: set an Entra admin, then run `docs/sql/grant-managed-identity.sql`
   to create the Function App's managed-identity role.

When an AI/Speech resource is **not configured**, the app keeps working and says so in the UI:
- the assistant falls back to a deterministic, rule-based command parser (labelled "offline parser")
- diary summaries fall back to a template built only from recorded data (labelled "auto summary")
- speech falls back to the browser's Web Speech API if present, otherwise to text input

## 5. Data model (PostgreSQL)

All tables use UUID PKs (`gen_random_uuid()`), `user_id` FK → `users` with `ON DELETE CASCADE`,
`created_at` and `updated_at` as `timestamptz` (UTC), and RLS policies. See `apps/api/migrations/`.

```
users ─┬─ user_preferences (1:1: theme, dashboard layout, water goal, notification prefs)
       ├─ calendar_events (rrule, category, all_day, kind: event|birthday|anniversary|meeting|appointment)
       ├─ tasks (priority, due_at, estimate_minutes, scheduled_start, status, completed_at, category)
       ├─ reminders (rrule|one-time, next_fire_at, snoozed_until, priority, status, source medicine_id)
       │     └─ notification_jobs (unique reminder_id+scheduled_for) ─ notifications
       ├─ water_logs, sleep_logs, mood_entries
       ├─ medicines ─ medicine_logs (taken|skipped, scheduled_for)
       ├─ habits ─ habit_logs (unique habit_id+log_date)
       ├─ photos (blob paths, taken_on, category, pinned) ─ photo_events (M:N calendar_events)
       ├─ diary_entries (kind: journal|gratitude|voice_note|note, entry_date)
       ├─ daily_timeline (user corrections over auto entries: hidden / label_override)
       ├─ daily_summaries (entry_date, period, content, source_hash → stale detection, generator)
       ├─ support_requests (topic, status: waiting|answered|closed, unread) ─ support_messages (sender: user|team)
       └─ goals ─ goal_milestones
```

## 6. Code layout

```
life-planner/
  packages/shared   Zod schemas, types, recurrence + date utilities (used by web and api)
  apps/api          Azure Functions v4 (programming model v4), esbuild bundle
    src/core        db (pool, RLS tx), auth, http helpers, errors, config, logging
    src/modules/*   one folder per domain: routes + service
    src/jobs        timer / queue triggers
    migrations      ordered SQL migrations
  apps/web          React 19 + Vite + Tailwind v4
    src/app         router, providers, layout (sidebar/bottom nav)
    src/themes      six themes as design tokens + decorative art
    src/features/*  one folder per domain: api hooks + components + page
    src/components  shared UI primitives (shadcn-style)
  infra             Bicep (main.bicep + modules), parameters per environment
  .github/workflows CI (typecheck, tests, build) + deploy
```

## 7. Implementation phases

| Phase | Scope |
|---|---|
| 1 | Assessment, architecture, monorepo scaffold |
| 2 | Design system, six themes, navigation, dashboard |
| 3 | Auth (Entra + dev mode), Functions core, PostgreSQL + migrations, Blob |
| 4 | Calendar (recurrence, conflicts), tasks, reminders |
| 5 | Water, sleep, medicine, habits |
| 6 | Photos & memories |
| 7 | AI voice + text assistant, Plan My Day |
| 8 | Diary engine, historical diary, On This Day |
| 9 | Goals, Year in Review (PDF), notifications |
| 10 | Tests, security review, performance, IaC, CI/CD |
