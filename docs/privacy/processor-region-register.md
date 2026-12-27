# Dayvune — Processor & Region Register

> Draft, 2026-12-27. Verify every region/status against the live Azure portal /
> provider dashboards; do not copy from memory. **TBD/verify** = not confirmed.
> No account IDs, keys, or secrets in this file.

| # | Processor / service | Role | Personal data involved | Region | Status | Contract/DPA | Notes |
|---|---|---|---|---|---|---|---|
| 1 | Microsoft Azure — PostgreSQL Flexible Server | Processor (hosting/DB) | All account + planner/journal/money/health-adjacent/billing/consent data | East Asia | Active (dev + prod) | TBD — record Microsoft DPA/terms relied on | Prod backups 7-day retention; public endpoint / AllowAzureServices — private networking TBD |
| 2 | Microsoft Azure — Functions | Processor (compute/API) | Data in transit for API requests, jobs (incl. nightly diary if `ai_diary`) | TBD/verify (per environment) | Active | TBD | Diagnostic log settings TBD |
| 3 | Microsoft Azure — Blob Storage | Processor (file storage) | User photos; deployment artefacts | TBD/verify | Active | TBD | Private container; SAS scope/expiry, soft-delete/versioning TBD/verify |
| 4 | Microsoft Azure — Static Web Apps | Processor (frontend hosting/CDN) | IP/request logs (verify), static assets | TBD/verify (SWA region + CDN edge) | Active | TBD | Custom domains dayvune.com / www |
| 5 | Microsoft Azure — OpenAI | Processor (AI inference) | `ai_assistant`: requests + planner context; `ai_diary`: journal/timeline for summaries | South India | Active, consent-gated | TBD — verify data-use/retention/abuse-monitoring terms for deployment | GlobalStandard deployment type may route inference beyond region — **verify and disclose accurately** |
| 6 | Microsoft Azure — AI Speech | Processor (speech-to-text) | Voice audio (browser → Speech via short-lived token) | Central India | Active, consent-gated (`voice`) | TBD | Audio retention/logging settings TBD/verify |
| 7 | Microsoft Azure — Key Vault | Processor (secrets) | No user content expected; service secrets only | TBD/verify | Active | TBD | Public endpoint posture TBD |
| 8 | Microsoft Entra External ID | Processor / identity provider | Email, credentials (held by Microsoft), sign-in logs, profile claims | TBD/verify (tenant data residency) | Active | TBD | Email/password + Google federation; demo/reviewer account exists — keep inventoried, rotate password |
| 9 | Google (Sign in with Google) | Identity provider | Email/profile claims shared at sign-in (verify scopes) | TBD/verify (Google global) | Active | Google terms — record | Only for users who choose Google sign-in |
| 10 | Browser vendor speech recognition | Independent service via user's browser | Voice audio if browser route used instead of Azure Speech | TBD — depends on browser/vendor | Possible fallback, `voice`-gated | User's browser terms | Must be disclosed; Dayvune does not control vendor retention |
| 11 | Razorpay | Payment processor (may be independent fiduciary for some purposes — lawyer to confirm) | Name/email/contact as provided at checkout, order/payment IDs, plan | TBD/verify (Razorpay infra) | Test mode verified on dev; live pending website approval + prod keys | TBD — record Razorpay terms/DPA | Card/UPI data handled by Razorpay; webhook signature verification (verify prod) |
| 12 | Resend | Processor (transactional email) | Email address, plan/payment/renewal message content | TBD/verify | **Inactive** — templates built, not configured | TBD before activation | Do not activate until register + Privacy Policy updated |
| 13 | Meta WhatsApp Business Platform | Processor (messaging) | Mobile number, reminder content/metadata | TBD/verify | **Future — not built** | TBD before launch | Needs dedicated number, opt-in/`whatsapp` consent, STOP, template approval |
| 14 | Hostinger | Domain/DNS registrar | Operator account data; DNS records (no user content expected) | TBD/verify | Active | TBD | Keep Search Console verification TXT; DNS changes logged |
| 15 | GitHub | Source hosting / CI | Code, CI logs (no prod user data expected — verify no seeds/fixtures with real data) | TBD/verify | Active; repo private | TBD | Workflow files uploaded by Shiva; Dependabot enabled; secret scanning availability TBD |
| 16 | Analytics provider | Processor | Aggregate usage (only with `analytics` consent) | TBD | **None selected — TBD** | TBD before any use | Do not add trackers before consent gate + policy update |
| 17 | Marketing provider | Processor | Contact + campaign data (only with `marketing` consent) | TBD | **None selected — TBD** | TBD before any use | Essential service messages are separate |

## Rules

- No new processor, region change, or new data category shared without updating this
  register, [data-map.md](data-map.md), Privacy Policy, and DPIA **before** go-live.
- Record for each active processor: DPA/terms link + date reviewed, sub-processor list
  location, breach-notification commitment, deletion-on-termination terms. All **TBD**.
- Prefer India regions where feasible; where not (e.g. PostgreSQL East Asia), record why
  and ensure public copy does not claim India-only hosting.
- Review at least quarterly and on provider change. Last verified: **TBD — first
  verification pass pending** (owner TBD).
