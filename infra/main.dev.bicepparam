using './main.bicep'

param env = 'dev'
// Fill these from your Entra External ID tenant and Entra admin group (see docs/DEPLOYMENT.md).
param entraIssuer = 'https://<tenant-subdomain>.ciamlogin.com/<tenant-id>/v2.0'
param entraAudience = '<api-app-client-id>'
param pgAdminObjectId = '<entra-admin-group-object-id>'
param pgAdminPrincipalName = '<entra-admin-group-name>'
param pgAdminPrincipalType = 'Group'
param deployOpenAi = true
param deploySpeech = true
