# Dayvune — Data Map

> Draft, 2026-12-27. Legal/consent version 2026-12-28.1. Verify against live schema,
> code, and Azure resource config before relying on this. **TBD/verify** = not confirmed.

## Roles

- **Data Fiduciary:** Dayvune operator — legal identity **TBD (decision required)**.
  Public contact: contact@dayvune.com.
- **Data Principals:** Registered users. No minimum age / no 18+ declaration at
  sign-up (owner decision 2026-12-28, test branch); see lawyer pack — verifiable
  guardian-consent position for minors is an open legal risk, not yet implemented.
- **Data Processors:** See [processor-region-register.md](processor-region-register.md).

## Consent model

Terms/Privacy acceptance (legal version 2026-12-28.1, recorded with timestamp) turns
every consent purpose **on by default**, as the sign-up checkbox, Terms section 9 and
Privacy section 6 state (Shiva decisions 2026-12-28 — **lawyer to review**
bundled-consent/withdrawal risk). `analytics` and `marketing` are **always on** under
the Terms (no Settings switch, withdrawal attempts not applied); the other purposes
are withdrawable/re-grantable in Settings and enforced server-side (verify each gate
in prod):

| Purpose | Processing if granted | If off / withdrawn |
|---|---|---|
| `ai_assistant` | Azure OpenAI: assistant, Plan My Day, food estimates (request + needed planner context), 2-minute step ideas (only the task or habit title, when "Just start tiny" is opened) | Deterministic/non-AI fallbacks |
| `ai_diary` | Azure OpenAI: journal + timeline → diary summaries, incl. nightly Auto Diary | No AI diary generation |
| `voice` | Azure Speech, or browser vendor if browser speech recognition is used | Voice dictation / Azure Speech tokens blocked |
| `whatsapp` | Meta WhatsApp Business Platform reminders to a user-provided mobile number (**future, not yet built**) | No WhatsApp reminders |
| `analytics` | Product analytics (aggregate feature usage) — **always on**, no toggle | Cannot be turned off in Settings; essential security/diagnostic logs are separate |
| `marketing` | Marketing messages — **always on**, no toggle | Cannot be turned off in Settings; essential account/payment/security/service messages separate |
| `receipt_scan` | Azure OpenAI: one receipt picture per scan, asked on first use. Re-encoded first (location and other metadata removed), held in memory for the request only, never written to storage, database or logs. May show names, phone numbers, card digits | Expenses are added by hand |

Core planner processing (account, tasks, journal storage, billing) does not depend on
optional consent. Lawful basis wording for core processing: **TBD — lawyer to confirm**
(consent vs. legitimate uses under DPDP Act §7, incl. voluntarily-provided data).

## Data categories

Source: DB migrations `001`–`015` in this repo (table names below). Field-level
inventory: **TBD — generate from schema and review.**

| Category | Examples (tables) | Purpose | Sensitivity notes |
|---|---|---|---|
| Identity/account | `users`, `user_preferences`; Entra External ID / Google sign-in identifiers, email, display name (verify exact claims stored) | Account, sign-in, personalisation | Credentials held by Entra/Google, not Dayvune DB (verify no password storage) |
| Legal/consent evidence | Legal acceptance (version+timestamp); `user_consents`, `user_consent_history` | Prove acceptance/consent & withdrawal | Retain as evidence — see retention schedule |
| Planner content | `calendar_events`, `tasks`, `goals`, `goal_milestones`, `habits`, `habit_logs`, `reminders`, `saved_items`, `focus_sessions`, `activity_logs`, `daily_checkins` | Core planner (Today/Plan/Track) | User-entered; may reveal routines/location — treat as personal data |
| Journal/diary | `diary_entries`, `daily_timeline`, `daily_summaries` | Journal; AI summaries only with `ai_diary` | Potentially highly sensitive free text |
| Health-adjacent | `medicines`, `medicine_logs`, `water_logs`, `sleep_logs`, `mood_entries`, `body_profiles`, `weight_logs`, `meal_logs`, `foods`, `food_logs`, `food_estimates` | Track features; food estimates may use `ai_assistant` | Health-related; minimise AI context; never use for ads (policy decision — confirm) |
| Money | `expenses`, `expense_tags`, `expense_tag_links`, `bills`, `budgets` | Money section (rupees) | Financial data entered by user; not bank credentials (verify none collected) |
| Photos | `photos`, `photo_events`; image files in Azure Blob (private container) | Photo timeline | May contain faces/location metadata — EXIF handling **TBD/verify**; no facial recognition |
| Assistant | `assistant_actions`; AI request/response handling (verify what is logged/stored) | AI assistant actions | Only with `ai_assistant`; prompt logging **TBD/verify** |
| Notifications | `notification_jobs`, `notifications` | In-app reminders/notifications | Future WhatsApp needs mobile number + `whatsapp` consent |
| Billing | `billing_orders`, `user_entitlements` | Razorpay checkout, plan entitlement | Card/UPI details handled by Razorpay, not stored by Dayvune (verify); order/payment IDs stored |
| App settings | `app_settings` (receipt scan limits) | Set by admins | No personal data except which admin changed it |
| Usage/email events | `ai_usage_events`, `email_events` | AI caps/cost, email delivery records | Minimise content; no journal text in usage events (verify) |
| Security/diagnostic logs | Function/platform logs (exact fields **TBD/verify**) | Security, debugging, abuse prevention | Redact secrets/personal data; retention **TBD** |
| Device/browser | Browser speech vendor processing if used (`voice`); cookies/local storage inventory **TBD/verify** | Dictation, session, preferences | Disclose browser-vendor route in Privacy Policy (verify live wording) |

**Not collected (verify and keep true):** Aadhaar/government IDs, bank/card credentials,
precise location tracking, contacts, facial-recognition templates. If any feature starts
collecting these, update this map + Privacy Policy + DPIA first.

## Systems & flows (summary)

1. Browser PWA (Azure Static Web Apps) → Azure Functions API → PostgreSQL (East Asia).
2. Photos: API issues short-lived access to private Azure Blob container (verify SAS
   scope/expiry in prod; HTTPS-only).
3. Auth: Microsoft Entra External ID (email/password, Google federation). Google is an
   identity provider for sign-in; data shared with Google **TBD/verify** (claims/scopes).
4. AI (consent-gated): Functions → Azure OpenAI (South India) for assistant/Plan My Day/
   food estimates (`ai_assistant`) and diary summaries (`ai_diary`).
5. Voice (consent-gated): browser → Azure Speech (Central India) via short-lived token,
   **or** browser vendor speech recognition — user must be told which (verify UX copy).
6. Payments: Razorpay checkout; webhooks → Functions → `billing_orders`/`user_entitlements`.
7. Email: Resend templates built but **inactive** until API key/sender configured.
8. WhatsApp: **future** Meta WhatsApp Business Platform; not yet built. Requires mobile
   number capture, `whatsapp` consent/opt-in, STOP handling before launch.
9. Backups: PostgreSQL automated backups, prod retention 7 days (verify dev + Blob
   versioning/soft-delete settings).

## Cross-border / region note

PostgreSQL is in **East Asia** (outside India); OpenAI South India, Speech Central India.
DPDP Act permits transfers except to countries restricted by Government notification —
lawyer to confirm current position + any sectoral rules. Do **not** claim India-only
hosting. Regions for Blob/Functions/SWA/Entra/Key Vault: **TBD/verify** in register.

## Accuracy & minimisation checks (TBD)

- [ ] Field-level schema export reviewed; unused fields removed.
- [ ] AI context minimised (only fields needed per feature); no training-use claim
      without verifying Azure OpenAI data-use terms for the deployment type.
- [ ] Log redaction verified (no tokens, journal text, payment secrets).
- [ ] EXIF/location stripping for photos decided and implemented or disclosed.
