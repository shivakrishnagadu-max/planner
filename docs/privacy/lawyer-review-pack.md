# Dayvune — Lawyer Review Pack

> Prepared 2026-12-27 for review by a qualified Indian lawyer (and accountant where
> noted). Facts below are Shiva/Muse working context — lawyer to verify. This pack
> does not publish operator address/phone; disclosure is itself Decision 1.
> Public contact today: contact@dayvune.com. Legal/consent version: 2026-12-28.1.

## Product snapshot

Dayvune (dayvune.com): calm all-in-one personal life planner PWA — Today, Plan, Track,
Money (rupees), Journal. Azure: PostgreSQL East Asia, OpenAI South India, Speech
Central India, Blob, Functions, Static Web Apps, Entra External ID + Google sign-in.
Razorpay billing (test verified on dev; live pending website approval/prod keys).
Resend email inactive. Meta WhatsApp reminders future/not built. Pricing: Free ₹0,
Founding ₹99/yr, Base ₹299/yr, AI Premium ₹499/yr (verify live pages at review time).
Consent purposes turn on by default when the user accepts the Terms at sign-up or a
new legal version (Shiva decision 2026-12-28): `ai_assistant`, `ai_diary`, `voice`,
`whatsapp` are withdrawable in Settings. **Shiva decision 2026-12-28:** `analytics`
and `marketing` are always on under the Terms, toggles removed, withdrawal attempts
not applied — lawyer to review DPDP consent/withdrawal and marketing opt-out risk
before prod. No analytics/marketing provider is wired up yet (see processor
register). Age limit removed by owner decision 2026-12-28 (test branch; legal version
2026-12-28.1) — no 18+ declaration, no guardian-consent flow yet. Udyam registration
exists for Dayvune as a proprietorship (certificate available to lawyer privately);
no GSTIN published; no registered address/phone published on website.

## Decision 1 — Legal disclosure identity (Shiva + lawyer)

| Option | What is published | Pros | Risks / questions |
|---|---|---|---|
| **A. Email-only (current)** | Brand "Dayvune" + contact@dayvune.com only | Privacy/safety for home-based operator; matches Shiva's current instruction | May fail DPDP notice/grievance expectations, Consumer Protection (E-Commerce) Rules seller disclosure, IT Act/SPDI-era grievance-officer norms, Razorpay KYC/website review; enforceability/trust; checkout legal name mismatch |
| **B. Publish proprietor + address + phone + named grievance officer** | Full operator identity on Terms/Privacy/Contact + grievance officer name/contact | Clearest compliance posture; Razorpay name alignment | Personal safety/privacy exposure if home address; spam/harassment; address-change maintenance |
| **C. Registered/virtual office + business phone** | Business address (virtual/registered office), dedicated phone, named grievance officer (may be proprietor), email | Separates home from business; professional; supports future GST/banking | Cost; virtual-office legitimacy for Razorpay/GST/bank/DPDP notices; mail-handling reliability; must actually receive legal notices |

Lawyer asks: Which disclosures are mandatory for (i) DPDP Act notice + grievance
redressal, (ii) e-commerce/consumer rules for a paid digital service, (iii) IT Act
intermediary rules (applicable at all?), (iv) Razorpay/payment-aggregator requirements,
(v) contract formation/enforceability of Terms? Is a named grievance officer required
now, and must name/address/phone be public or is email + in-app sufficient? Interim
risk if A continues until launch scale X?

## Decision 2 — DPDP compliance position

- Notice + consent: Is combined Terms/Privacy acceptance + separate unticked optional
  purposes sufficient? Notice language/format (English + Eighth Schedule languages?),
  consent-manager readiness, withdrawal parity, consent evidence fields/retention.
- Lawful basis for core processing; legitimate uses; employment/children exceptions N/A?
- Rights timelines under DPDP Rules (current status/forms), grievance timeline,
  nominee procedure, authorised agents.
- Breach: Board + user notification content/timing, 72-hour detailed report, CERT-In
  overlap/applicability, processor contract clauses.
- Cross-border: PostgreSQL East Asia, Google/Razorpay/Meta global infra, Azure OpenAI
  GlobalStandard routing — restricted-country notification status, disclosure wording.
- Significant Data Fiduciary thresholds; DPIA/audit/DPO duties if notified.
- Retention: post-deletion consent/legal evidence period; billing/tax period (with
  accountant); log retention; support/grievance record period.
- Do-not-claim list confirmation: no "DPDP compliant/certified", "100% secure",
  "India-only hosting", "breach-ready" until evidenced.

## Decision 3 — Children: age limit removed, guardian consent open

Current: owner removed the age limit on 2026-12-28 (test branch). Terms/Privacy now
say Dayvune sets no minimum age, but consent required by applicable law (e.g. DPDP
verifiable parental consent for under-18s in India) must be given. No guardian-consent
flow, age check, or child-specific tracking/targeted-ad controls are implemented yet.
Asks: Is this wording enough, or must a verifiable guardian-consent flow ship before
minors may use Dayvune (journal/health data, AI, payments)? What marketing/tracking
prohibitions apply to children? Recommended launch position?

## Decision 4 — Payments, consumer, tax

- Razorpay: business-name change to Dayvune (Udyam), website verification, checkout/
  receipt legal name, refund policy (7-day window), chargebacks, subscription/auto-
  renewal (currently none — confirm), pricing display, Founding-price scarcity claim
  ("first 100") substantiation.
- Consumer/e-commerce: seller disclosure, grievance officer, refund timelines,
  digital-goods/shipping page appropriateness, dark-pattern avoidance (consent UX).
- GST/invoice (accountant): GST registration threshold for services/inter-state digital
  supply, place of supply, invoicing/receipts, TDS/income-tax record retention, Udyam
  benefits/limits, proprietorship vs company as revenue grows.

## Decision 5 — IP & brand

- Trademark search + filing for "Dayvune" (and logo/mascot): likely **Class 42**
  (SaaS/software services) and **Class 9** (downloadable software/app); consider
  Class 35/41 only if relevant. Prior-use evidence, domain/social handles, watch service.
- Copyright: proprietary LICENSE, Terms IP clause, user-content licence needed to
  operate/AI-process journal/photos, AI-output ownership, takedown process.
- Open-source licences in stack; font/image/icon licences for landing/mascot.

## Decision 6 — AI, voice, WhatsApp specifics

- AI: disclosure that summaries/assistant are AI-generated, accuracy/medical/financial
  advice disclaimers (medicines/mood/money features), training-use wording, human
  review, prompt/output retention, Azure OpenAI terms.
- Voice: Azure Speech vs browser-vendor disclosure and consent granularity.
- WhatsApp (pre-launch): Meta policy, opt-in/STOP, template categories, number
  verification, message-content minimisation (avoid journal/health content in reminders).

## Materials for lawyer

This folder (data map, processor register, retention schedule, rights SOP, breach
runbook, DPIA), live Terms/Privacy/Pricing/Refunds/Contact pages, sign-up + Settings
consent screenshots, Razorpay status, Udyam certificate (private). Requested output:
marked-up policies, Decision 1 recommendation, retention periods, rights/breach
timelines, minors position, trademark filing plan, launch-blocking vs later items.
