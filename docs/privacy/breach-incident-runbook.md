# Dayvune — Breach & Incident Runbook

> Draft, 2026-12-27. For personal-data breaches and security incidents. Not legal
> advice; involve a lawyer immediately for any real breach. Incident lead / on-call:
> **TBD — named responsible person not yet decided.** Contact: dayvunecontact@gmail.com.

## Definitions

- **Personal data breach (DPDP Act):** unauthorised processing, accidental disclosure,
  acquisition, sharing, use, alteration, destruction, or loss of access to personal
  data compromising confidentiality, integrity, or availability.
- Treat suspected breaches as breaches until triaged out. Ransomware, lost backups,
  leaked SAS/tokens, misdirected email/WhatsApp, and processor breaches all count
  for assessment.

## Notification duties (plan to these; lawyer confirms current Rules/forms)

1. **Affected Data Principals:** notify **without delay** with: nature/extent of
   breach, consequences, mitigation measures taken, safety measures the user should
   take, and business contact (dayvunecontact@gmail.com; named contact TBD).
2. **Data Protection Board of India:** notify **without delay**, then provide a
   **detailed report within 72 hours** of becoming aware (extensions only if Board
   allows — lawyer to confirm current DPDP Rules, format, and portal).
3. **CERT-In assessment:** assess whether the incident is a reportable cyber incident
   under CERT-In directions (e.g. unauthorised access, data breach/leak, ransomware,
   identity theft, attacks on critical systems). CERT-In reporting window is short
   (historically 6 hours for specified incidents) — **verify current directions and
   applicability with lawyer/security adviser at incident time; do not assume DPDP
   notification replaces CERT-In or vice versa.**
4. **Processors:** if a processor (Microsoft/Google/Razorpay/Resend/Meta) is involved,
   demand their breach notice, scope, and logs in writing; if Dayvune discovers a
   processor-side issue, notify the processor immediately.
5. **Payment incidents:** notify Razorpay/acquiring bank per their terms (TBD — record
   exact route); PCI scope is Razorpay's, but Dayvune still owns user communication.

## Response steps

### 0–1 hour: contain & preserve
- [ ] Declare incident, start timeline log (IST + UTC), assign lead (TBD roster).
- [ ] Contain: revoke/rotate exposed keys/tokens/SAS, disable affected accounts/
      endpoints, block attacker IPs, pause AI/WhatsApp/email sending if abused.
- [ ] Preserve evidence: logs, snapshots, headers, screenshots; do not wipe/rebuild
      before capturing; restrict incident file access.
- [ ] Call lawyer; assess Board/CERT-In/Razorpay duties above. Start clocks from
      **awareness** time and record it.

### 1–24 hours: scope & notify
- [ ] Determine: what data, whose, how many, when, how, still ongoing?
- [ ] Notify Board without delay; notify affected users without delay (plain language,
      no minimising, specific protective steps: password reset, watch for phishing,
      payment vigilance as relevant).
- [ ] Force password/session reset via Entra if credentials/sessions implicated (verify
      procedure); rotate Razorpay/webhook/Resend secrets if implicated.
- [ ] Prepare detailed Board report for the 72-hour deadline: facts, timeline, data
      categories, affected count, cause (if known), containment, remediation, user
      notification proof, contact person (TBD).

### 24–72 hours: report & remediate
- [ ] File detailed Board report within 72 hours; complete CERT-In report if assessed
      reportable; update users if scope changes.
- [ ] Patch root cause; review similar surfaces (IDOR, SAS scope, CORS, CSP, public
      endpoints, log redaction); add alerts with a real recipient (known gap — TBD).

### After: close & learn
- [ ] Post-incident review within TBD days: cause, detection gap, timeline performance
      vs. notification duties, corrective actions with owners/dates.
- [ ] Update data map, DPIA/threat model, evidence pack; retain incident record per
      retention schedule (period TBD — lawyer).
- [ ] Tabletop exercise at least annually (propose; owner TBD) using a fake scenario.

## Templates to prepare before launch (TBD)

- [ ] User breach notification (email + in-app), Board initial notice, Board detailed
      report, CERT-In report fields, processor escalation email, status-page/FAQ text.
- [ ] Contact tree: Shiva, lawyer, Azure support route, Razorpay support, Entra admin
      recovery — stored access-controlled, **not** in git with personal phone numbers.

## Known readiness gaps (2026-12-27 audits)

- No named incident lead/grievance officer; alert action-group recipient TBD.
- Diagnostic logging not fully defined; private networking/default-deny pending.
- Exposed Razorpay test secret + demo password rotation pending (verify done).
- Do not claim breach-readiness publicly until runbook is exercised.
