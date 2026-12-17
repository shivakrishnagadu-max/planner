using './main.bicep'

param env = 'prod'
param entraIssuer = 'https://<tenant-subdomain>.ciamlogin.com/<tenant-id>/v2.0'
param entraAudience = '<api-app-client-id>'
param pgAdminObjectId = '<entra-admin-group-object-id>'
param pgAdminPrincipalName = '<entra-admin-group-name>'
param pgAdminPrincipalType = 'Group'
param deployOpenAi = true
param openAiCapacity = 60
param deploySpeech = true
param extraCorsOrigins = []
