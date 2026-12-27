# Dayvune — Rights & Grievance SOP

> Draft, 2026-12-27. Internal procedure; public wording lives in the Privacy Policy.
> Named grievance officer / responsible person: **TBD — decision required** (see
> [lawyer-review-pack.md](lawyer-review-pack.md)). Until decided, requests go to
> **dayvunecontact@gmail.com** and Shiva (or delegate TBD) owns handling. Do not publish
> a name/address/phone that has not been decided.

## Rights covered (DPDP Act)

Access to personal data + processing summary; correction/completion/updating;
erasure; withdrawal of consent (optional purposes, as easy as giving it — Settings);
grievance redressal; nomination (exercise of rights on death/incapacity — procedure
**TBD — lawyer**). Also handle: data export/portability-style requests (product feature,
verify scope), account deletion, marketing opt-out, WhatsApp STOP (future).

## Intake

- Channels: in-app Settings (consent withdrawal, account deletion, export — verify each
  live), email to dayvunecontact@gmail.com. Future: WhatsApp STOP.
- Log every request in [rights-grievance-register.csv](rights-grievance-register.csv)
  (or its successor system) on receipt: date, channel, type, identity-verification
  status. Never log passwords, full journal content, or payment credentials.
- Acknowledge promptly (target **TBD — set internal SLA**; propose ≤3 business days).
  DPDP Rules timelines for grievance/rights responses: **TBD — lawyer to confirm**
  current Rules position; until then work to the shortest reasonable timeline and
  record dates so compliance can be evidenced.

## Identity verification (proportionate)

- Signed-in requests: session is primary proof; step-up/re-auth for export + deletion
  (verify implemented).
- Email requests: reply only to the account email; ask for minimal corroboration;
  never ask for password, OTP, card details, or government ID unless lawyer advises a
  specific case requires it.
- If identity cannot be verified: explain what is needed, do not disclose data, log it.
- Authorised agent / nominee / guardian requests: **TBD — lawyer** (esp. minors).

## Handling by type

| Type | Steps | Notes |
|---|---|---|
| Access / export | Generate export of account data (scope TBD/verify: planner, journal, money, photos list/files, consent history, billing); deliver via secure, expiring route (verify); log delivery | Exclude other users' data, secrets, internal logs; explain AI-processed summaries |
| Correction | User self-corrects in app where possible; otherwise correct DB + confirm; propagate to processors where feasible (Entra profile, Razorpay contact) | Log fields changed (not old sensitive values) |
| Erasure / account deletion | Follow [retention-erasure-schedule.md](retention-erasure-schedule.md): DB + Blob + Entra + queues; state backup age-out (prod ≤7 days) and TBD evidence/billing exceptions | Confirm completion by email |
| Consent withdrawal | Settings toggle per purpose (`ai_assistant`, `ai_diary`, `voice`, `whatsapp`, `analytics`, `marketing`); server gates stop processing; email requests applied manually + confirmed | Withdrawal ≠ account deletion; past lawful processing unaffected (lawyer wording TBD) |
| Grievance | Acknowledge, investigate, respond with outcome + escalation route (Data Protection Board complaint right — public wording TBD lawyer) | Escalate billing grievances with Razorpay where needed; refund policy 7-day window per public page (verify live) |
| Nomination | TBD — lawyer | Do not improvise |

## Refusal / partial fulfilment

Only where law permits (e.g. retention obligation, others' rights, unverifiable
identity, manifestly unfounded — lawyer to confirm grounds). Always: explain plainly,
state what was done, give grievance/Board escalation info, log reasoning.

## Register discipline

- One row per request; update status/dates; no real register data committed to git if
  it contains personal data — keep the live register in an access-controlled location
  **TBD**, commit only the blank template.
- Review register monthly (owner TBD) for overdue items; report counts (not content)
  in evidence pack.

## Open items

- [ ] Named grievance officer/responsible person + public disclosure decision.
- [ ] Response timelines per DPDP Act/Rules + IT/e-commerce rules (lawyer).
- [ ] Export scope/format + secure delivery + step-up auth verified.
- [ ] Nominee/guardian/authorised-agent procedure (lawyer).
- [ ] Template replies (acknowledge, verify, complete, refuse) — draft after lawyer review.
