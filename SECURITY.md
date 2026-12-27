# Security policy

Dayvune handles personal planning, health, money, journal and photo data. Please report suspected vulnerabilities or unauthorised access privately to dayvunecontact@gmail.com. Do not include other users' personal data, passwords, tokens or payment credentials in a report.

We acknowledge privacy/security grievances within 48 hours and aim to resolve them within one month, or sooner where law requires. If a personal-data breach is confirmed, we will investigate, contain and remediate it, and notify affected users and regulators where required by applicable law.

Please do not publicly disclose a vulnerability until we have had a reasonable opportunity to investigate and fix it. Good-faith research must not access, modify, delete or exfiltrate another person's data, disrupt the service, or bypass payment/access controls.

## Repository security automation

Dependabot alerts/security updates are enabled. CodeQL and gitleaks secret-scan
workflow files are prepared for the repository owner to upload to
`.github/workflows/` (the automation account cannot push workflow files);
until they are uploaded and a first run succeeds, do not claim CodeQL or
secret scanning is active in CI. Privacy registers, breach runbook and
evidence checklist live in `docs/privacy/`; network cutover plan in
`docs/network-cutover.md`.
