using './main.bicep'

param env = 'dev'
// Entra External ID tenant "My Life Planner" (mylifeplannerbi4u.onmicrosoft.com). Its tokens use the
// tenant id as the ciamlogin.com subdomain in the issuer.
param entraIssuer = 'https://122c6fc1-a2a4-477d-85df-81c9652e9a21.ciamlogin.com/122c6fc1-a2a4-477d-85df-81c9652e9a21/v2.0'
param entraAudience = '147b9dfd-9186-4fd6-a929-7502f884f143' // lifeplanner-api
// Entra group in the subscription's directory that administers PostgreSQL.
param pgAdminObjectId = '0f077d07-0533-4398-90ab-cb5fbf8a8dc1'
param pgAdminPrincipalName = 'lifeplanner-pg-admins'
param pgAdminPrincipalType = 'Group'
// This subscription has GlobalStandard quota for gpt-4o-mini; Central India only offers it as
// provisioned capacity, so the OpenAI account lives in South India.
param deployOpenAi = true
param openAiModel = 'gpt-4o-mini'
param openAiModelVersion = '2024-07-18'
param openAiLocation = 'southindia'
param openAiCapacity = 30
param deploySpeech = true
// West Europe isn't taking new Static Web Apps on this subscription; East Asia is the nearest option.
param swaLocation = 'eastasia'
// This Visual Studio subscription can't create Burstable PostgreSQL in Central India or Southeast
// Asia ("SkuNotAvailable"); East Asia works. The API runs next to the database.
param computeLocation = 'eastasia'
// The default name was left reserved by the failed Central India attempts.
param pgServerName = 'psql-lifeplanner-dev-oew4z-ea'
// Custom domain origins: the SPA sends its own origin as the MSAL redirect URI and calls the
// Function App cross-origin, so both www and apex must be allowed by Function + Blob CORS.
param extraCorsOrigins = ['https://www.dayvune.com', 'https://dayvune.com']
// Accounts that answer in-app support requests (Entra object ids): dayvunecontact@gmail.com.
param supportOperatorIds = '65d184b5-b899-4931-aee9-9962de9684cc'
// Accounts that can open the admin view (users, plans, payments): dayvunecontact@gmail.com.
param adminUserIds = '65d184b5-b899-4931-aee9-9962de9684cc'
