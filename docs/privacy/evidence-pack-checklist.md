# Dayvune — Evidence Pack Checklist

> Draft, 2026-12-27. Accountability evidence for DPDP Act compliance efforts, Razorpay/
> partner review, and lawyer review. Store evidence access-controlled; commit only
> checklists/templates to git, never secrets or real user data.
> Evidence location + owner: **TBD**.

## Governance
- [ ] Operator identity decision record (legal name/address/phone/grievance officer —
      options A/B/C in lawyer pack) + date + who decided.
- [ ] Udyam certificate copy (restricted; address/phone not for publication).
- [ ] Named responsible person / grievance officer appointment (TBD) + contact route.
- [ ] Privacy docs version history (this folder) + public Terms/Privacy versions
      (current legal version 2026-12-28.1) with screenshots/PDFs of live pages + dates.
- [ ] Consent purpose wording history (`ai_assistant`, `ai_diary`, `voice`, `whatsapp`,
      `analytics`, `marketing`; consent version 2026-12-28.1; all purposes on by default at Terms acceptance, analytics/marketing always on, others withdrawable in Settings) + sign-up/Settings screenshots.

## Data & processors
- [ ] Data map verified against schema (field-level) — date/verifier.
- [ ] Processor-region register verified in Azure/provider portals — date/verifier.
- [ ] DPAs/terms for Microsoft, Google, Razorpay, Resend (pre-activation), Meta
      (pre-launch); sub-processor lists; Azure OpenAI data-use terms for deployment type.
- [ ] Region evidence: PostgreSQL East Asia, OpenAI South India, Speech Central India,
      Blob/Functions/SWA/Entra/Key Vault TBD; GlobalStandard routing verification.

## Consent & rights
- [ ] Test evidence: default-off, unticked sign-up boxes, Settings withdrawal, server
      gates (AI assistant/diary/voice/nightly job) blocking when off — dev + prod.
- [ ] Browser-voice disclosure screenshot/copy.
- [ ] Rights/grievance register (live, restricted) + monthly review notes + SLA stats.
- [ ] Export + account-deletion test on throwaway account (DB, Blob, Entra, queues).
- [ ] Retention purge job run logs (notifications >180d; ai_usage/email_events >13mo).

## Security
- [ ] Access inventory: Azure, Entra, GitHub, Razorpay, Hostinger, Google — who, MFA
      status, least-privilege review date. (No credentials in pack.)
- [ ] Rotation proof: exposed Razorpay test secret + demo password (verify done);
      prod secrets in Key Vault/app settings inventory (names only).
- [ ] Security headers/CSP status, CORS config, SAS policy, RLS/IDOR test results,
      dependency/Dependabot status, CodeQL/secret-scan status (workflow upload pending).
- [ ] Backup config (prod 7-day) + restore test report + deleted-user-in-restore plan.
- [ ] Alert rules with named recipient + test alert proof; diagnostic log settings.
- [ ] Private networking/default-deny status per resource (dev-first plan).

## Payments & consumer
- [ ] Razorpay website-approval + business-name ticket outcome; live-key activation
      record; test payment + refund evidence; receipt-email delivery proof.
- [ ] Pricing/refund/shipping/contact page screenshots (live prod, no TODOs).
- [ ] Invoice/GST position note from accountant (TBD); billing retention decision.

## Incidents
- [ ] Breach runbook + templates + contact tree (restricted); tabletop exercise record.
- [ ] Incident register (including "no incidents" periodic attestation, dated).

## Review
- [ ] DPIA/threat model review dates + residual-risk acceptance by Shiva.
- [ ] Lawyer review pack sent date, advice received, actions closed/open.
- [ ] Quarterly evidence review: date, reviewer, gaps, next actions.
