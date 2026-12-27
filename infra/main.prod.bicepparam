using './main.bicep'

param env = 'prod'
// Same Entra External ID tenant/app registrations as dev for now; the SPA redirect URIs must
// include the prod Static Web App hostname plus https://www.dayvune.com and https://dayvune.com.
param entraIssuer = 'https://122c6fc1-a2a4-477d-85df-81c9652e9a21.ciamlogin.com/122c6fc1-a2a4-477d-85df-81c9652e9a21/v2.0'
param entraAudience = '147b9dfd-9186-4fd6-a929-7502f884f143' // lifeplanner-api
// Entra group in the subscription's directory that administers PostgreSQL.
param pgAdminObjectId = '0f077d07-0533-4398-90ab-cb5fbf8a8dc1'
param pgAdminPrincipalName = 'lifeplanner-pg-admins'
param pgAdminPrincipalType = 'Group'
// Mirror dev regions/model: this subscription has GlobalStandard quota for gpt-4o-mini in
// South India; Static Web Apps + PostgreSQL/API compute work in East Asia.
param deployOpenAi = true
param openAiModel = 'gpt-4o-mini'
param openAiModelVersion = '2024-07-18'
param openAiLocation = 'southindia'
param openAiCapacity = 30
param deploySpeech = true
param swaLocation = 'eastasia'
param computeLocation = 'eastasia'
// Custom domain origins for Function + Blob CORS after dayvune.com moves to prod.
param extraCorsOrigins = ['https://www.dayvune.com', 'https://dayvune.com']
// Accounts that answer in-app support requests (Entra object ids): dayvunecontact@gmail.com.
param supportOperatorIds = '65d184b5-b899-4931-aee9-9962de9684cc'
// Accounts that can open the admin view (users, plans, payments): dayvunecontact@gmail.com.
param adminUserIds = '65d184b5-b899-4931-aee9-9962de9684cc'
