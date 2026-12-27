# Dayvune — Retention & Erasure Schedule

> Draft, 2026-12-27. Periods marked **TBD — lawyer/accountant** must not be treated as
> decided. Purge jobs must be verified as implemented + running; a schedule on paper
> is not erasure.

## Principles

- Keep personal data only while the purpose/account needs it or law requires it.
- On account deletion: erase account + content data, revoke sessions/tokens where
  feasible, delete photos from Blob, and let backups age out (below). Orphan-photo and
  silent-recreate edge cases must be tested (known audit gap — verify fix).
- Consent/legal-acceptance evidence and billing/tax records may need to outlive the
  account for a defined legal period (**TBD**); keep only the minimum fields, access-
  restricted, never reused for marketing/AI.
- Withdrawal of optional consent stops future processing for that purpose; it does not
  by itself delete core account data (user can also request erasure).

## Schedule

| Data | Retention | Trigger / mechanism | Status |
|---|---|---|---|
| Account + planner/journal/money/health-adjacent/photos/preferences | Until user deletes account (or erasure request is fulfilled) | Account deletion flow + Blob photo deletion | Verify end-to-end incl. orphan photos, Entra identity deletion/disable, Google-link handling |
| PostgreSQL automated backups (prod) | **7 days** | Azure backup retention | Verify dev retention + restore test; deleted data persists in backups ≤7 days, then ages out — disclose in Privacy Policy |
| Blob deleted objects / versions | TBD/verify | Soft-delete/versioning settings | TBD — set + document; align with backup disclosure |
| Notifications (`notifications`, read) | Purge read notifications **>180 days** old | Scheduled purge job | Verify job exists/runs; unread policy TBD |
| Notification jobs | TBD (propose: purge completed/failed >180 days) | Scheduled purge job | TBD confirm |
| AI usage events (`ai_usage_events`) | Purge **>13 months** | Scheduled purge job | Verify job; keep only aggregates after purge if needed |
| Email events (`email_events`) | Purge **>13 months** | Scheduled purge job | Verify job (Resend currently inactive) |
| Consent records + history (`user_consents`, `user_consent_history`) | While account exists **+ defined post-deletion legal period TBD — lawyer** | On deletion: move minimum evidence to restricted retention, purge at period end | **Flag: period + fields TBD**; do not delete evidence prematurely, do not keep indefinitely |
| Legal acceptance record (version + timestamp) | Same as consent evidence: account life + post-deletion period **TBD — lawyer** | As above | **Flag: TBD** |
| Billing orders / entitlements / invoices / tax records | **TBD — lawyer/accountant** (consider Income-tax/GST record periods, Razorpay dispute windows) | Retain minimum billing fields post-deletion; purge/anonymise after period | **Flag: do not purge or promise a period until advised**; GST applicability itself TBD |
| Security/diagnostic/platform logs | TBD (propose short, e.g. 30–90 days, then purge) | Azure log retention settings | TBD — set diagnostic settings; currently gap |
| Assistant actions / AI prompts-responses stored | TBD/verify what is stored; propose account-life or shorter | Review schema/logs | TBD |
| Support/grievance correspondence + register | TBD — lawyer (propose defined period after closure) | Register review/purge | TBD; see rights SOP |
| Breach/incident records | TBD — lawyer | Incident file retention | TBD |
| WhatsApp numbers/messages (future) | TBD before launch; delete on opt-out/STOP + account deletion | To be built | Not yet built |
| Analytics/marketing data (future) | TBD before any collection; delete on withdrawal | To be built | None collected currently (verify) |

## Erasure procedure (account deletion / erasure request)

1. Verify identity (signed-in session; step-up auth for export/deletion — verify built).
2. Explain consequences: plan/entitlement loss, refund policy interaction, backup
   age-out (≤7 days prod), evidence/billing minimum retained per TBD periods.
3. Delete/anonymise DB rows across all user tables (list from data map); delete Blob
   photos; cancel notification jobs; disable/delete Entra identity (verify capability
   + Google federation effect); stop WhatsApp/marketing if ever active.
4. Record completion in rights register (date, scope, exceptions retained + basis).
5. Confirm to user by email (dayvunecontact@gmail.com) with exceptions stated plainly.
6. Test quarterly on a throwaway account; keep test evidence (no real user data).

## Open items

- [ ] Lawyer: post-deletion consent/legal evidence period + minimum fields.
- [ ] Lawyer/accountant: billing/tax/invoice retention + GST position.
- [ ] Verify purge jobs (notifications >180d; ai_usage/email_events >13mo) implemented,
      scheduled, monitored, and failing loudly (alert recipient TBD).
- [ ] Verify deletion covers photos, Entra identity, sessions, queues, caches.
- [ ] Backup restore test + deleted-user-in-restore handling procedure.
