# Private networking / default-deny cutover (not applied)

Current state: PostgreSQL public access with AllowAzureServices firewall rule;
Storage, Key Vault, Azure OpenAI and Speech have public endpoints protected by
Entra/managed-identity auth (local auth disabled where supported). The Function
App runs on Flex Consumption.

## What is parameterised in Bicep (defaults = current behaviour)
- `networkDefaultDeny` (default `false`): when `true`, Storage/Key Vault get
  `networkAcls.defaultAction=Deny` with AzureServices bypass, and OpenAI/Speech
  get `networkAcls.defaultAction=Deny`.
- `pgPublicNetworkAccess` (default `Enabled`): `Disabled` also removes the
  AllowAzureServices firewall rule.

## Why not flip today
Default-deny without a verified Function outbound path can break photo SAS,
Key Vault secret reads, AI/Speech calls, queue triggers and pipeline DB
migrations. Browser clients also fetch photo SAS URLs directly from Blob, so
storage default-deny would block end-user photo loads unless a proxy/CDN or
user IP rules exist — this needs a product decision, not just a flag.

## Safe cutover plan
1. Dev: enable VNet integration for the Function App (Flex Consumption
   supports it; verify in dev), add private endpoints for Storage (blob+queue),
   Key Vault, OpenAI, Speech and PostgreSQL; private DNS zones linked to VNet.
2. Decide photo delivery: keep Blob public-endpoint + SAS (current), or proxy
   photos through the API (extra bandwidth/latency) to allow storage deny.
3. Pipeline migrations need DB access: self-hosted runner in VNet, or keep a
   temporary firewall rule step (current workflow already adds/removes one).
4. Test dev end-to-end (sign-in, photos, AI, speech, diary queue, deploy),
   then set `networkDefaultDeny=true` in dev params, retest, then prod.
5. PostgreSQL: only set `pgPublicNetworkAccess=Disabled` after private access
   is proven; note this is effectively one-way for some configurations —
   verify current Azure behaviour before applying to prod.

## Cost notes (verify current Azure pricing before committing)
Private endpoints are billed per endpoint per hour plus data processing;
VNet itself is free, but NAT gateway / private DNS / extra bandwidth and any
plan change add cost. Estimate several private endpoints across two
environments before approving; do not enable in prod on the free-credit budget
without Shiva's explicit cost approval.

## Rollback
Set `networkDefaultDeny=false` and redeploy Bicep (ACLs back to Allow);
private endpoints can remain unused. PostgreSQL public access re-enable may
require support/portal steps — treat as the last, separately approved step.
