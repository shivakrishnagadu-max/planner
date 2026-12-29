# Dayvune — DPIA & Threat Model (Draft)

> Draft, 2026-12-27. A Data Protection Impact Assessment in DPDP terms (systematic
> assessment of rights/risks + mitigation) combined with a practical threat model.
> Whether Dayvune is ever notified as a Significant Data Fiduciary (triggering formal
> DPIA/audit duties) is **TBD — lawyer**; doing this voluntarily is still good practice.
> Risk ratings are judgement calls for Shiva/lawyer to confirm, not measurements.

## Processing assessed

Core planner (tasks, calendar, habits, money, journal, health-adjacent logs, photos),
consent-gated AI (Azure OpenAI South India), voice (Azure Speech Central India /
browser vendor), Razorpay billing, inactive Resend email, future Meta WhatsApp.
PostgreSQL East Asia. Consent purposes turn on by default at Terms acceptance (2026-12-28); analytics/marketing always on, others withdrawable in Settings. Legal version 2026-12-28.1.
Full inventory: [data-map.md](data-map.md), [processor-region-register.md](processor-region-register.md).

## Why risk is non-trivial

Journal, mood, medicine, sleep, body/weight, money, photos, and daily timeline data
together can reveal intimate life patterns. Harm from breach/misuse: embarrassment,
family/workplace exposure, fraud/phishing using planner context, discrimination,
distress. AI diary/assistant increases exposure surface (context sent to OpenAI).
Minors' data raises risk further: age limit removed by owner decision 2026-12-28
(test branch), with no guardian-consent flow yet — open legal risk.

## Threats & mitigations

| Threat | Example | Mitigations (status) | Residual |
|---|---|---|---|
| Account takeover | Credential stuffing, phishing, session theft | Entra auth + Google sign-in; MFA availability TBD/verify; step-up for export/deletion TBD; breach runbook | Medium — verify MFA/reset flows |
| Cross-user access (IDOR/RLS failure) | API bug exposes another user's journal/photos | PostgreSQL RLS, JWT validation, audits found no obvious IDOR (2026-12-27) | Medium — keep authz tests in CI |
| Injection/XSS | Stored XSS in journal/task text | Parameterised queries, output encoding, CSP report-only → enforcement TBD; audits found no obvious SQLi/XSS | Medium until CSP enforced |
| Over-collection / consent bypass | AI diary runs without `ai_diary`; analytics before consent | Default-off purposes, server gates, sign-up unticked boxes (verify prod) | Medium — prod verification pending |
| AI context leakage | Excess journal/timeline sent to OpenAI; prompt logging | Minimise context per feature (TBD audit); verify Azure OpenAI retention/data-use; usage caps | Medium |
| Voice leakage | Audio to browser vendor without user understanding | `voice` consent + browser-vendor disclosure (verify live copy) | Medium |
| Photo exposure | Public blob, long-lived SAS, EXIF location | Private container, short-lived HTTPS SAS (verify prod), EXIF policy TBD | Medium |
| Payment fraud/webhook forgery | Fake webhook grants plan; refund abuse | Razorpay signature verification (verify prod), entitlement checks, 7-day refund policy | Low–Medium |
| Insider/operator access | Broad Azure/DB admin access to user journals | Least privilege, MFA, access inventory (TBD), no routine content access policy (TBD — write it) | Medium |
| Processor breach | Microsoft/Google/Razorpay/Meta incident | Register + DPAs TBD, breach runbook, processor escalation | Medium |
| Public endpoints | PostgreSQL AllowAzureServices, Key Vault/Storage/OpenAI/Speech public access | Private networking/default-deny plan (dev-first, pending), firewall review | Medium–High until done |
| Secrets exposure | Keys in git/chat/logs | Key Vault, log redaction, rotate exposed test secret/demo password (verify), secret scanning TBD | Medium |
| Deletion failure | Orphan photos, silent account recreate, backup resurrection | Deletion hardening + tests, backup age-out ≤7d prod, restore procedure TBD | Medium |
| WhatsApp misuse (future) | Reminders to wrong number, no STOP, template spam | Not built; require opt-in, number verification, STOP before launch | TBD at design |
| Minor's data | Under-18 signs up (now permitted; no age gate) | No guardian-consent flow yet; DPDP verifiable parental consent, tracking/targeted-ad limits for children TBD — lawyer | High — legal decision before prod |
| Availability/ransomware | DB loss, backup failure | 7-day prod backups; restore test pending; HA downsized for cost (risk accepted? record) | Medium |

## Necessity & proportionality

- Core planner data: necessary for the service user asked for.
- AI/voice/WhatsApp: on by default at Terms acceptance, withdrawable in Settings; analytics/marketing always on with no switch — bundled-consent/withdrawal risk to review with lawyer.
- Health-adjacent + journal: user-entered; avoid inferring diagnoses, avoid ads use,
  avoid selling/sharing data (state publicly only if true — verify policy wording).
- Analytics/marketing: none selected; do not add without fresh DPIA update.
- Data residency: East Asia DB is a cost/availability trade-off; disclose honestly,
  revisit India region when feasible (decision record TBD).

## Decisions & sign-off

- [ ] Shiva accepts residual risks above / requests changes. Date: TBD
- [ ] Lawyer reviews DPDP position (notice, consent, rights, breach, minors, transfer).
- [ ] Review triggers: WhatsApp launch, analytics/marketing, Resend activation,
      new AI feature, region change, breach, Significant Data Fiduciary notification.
