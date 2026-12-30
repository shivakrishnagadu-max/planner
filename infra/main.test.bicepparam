using './main.bicep'

param env = 'test'
// Entra External ID tenant "Dayvune" (dayvune.onmicrosoft.com, dayvune.ciamlogin.com). Its tokens
// use the tenant id as the ciamlogin.com subdomain in the issuer. Test switched 2026-12-30;
// dev/prod still use the old mylifeplannerbi4u tenant until Shiva approves those switches.
param entraIssuer = 'https://2fba0923-c7e4-4b61-983a-2855b53b6b22.ciamlogin.com/2fba0923-c7e4-4b61-983a-2855b53b6b22/v2.0'
param entraAudience = '2209e8ef-d709-4874-9b9c-7dc31e0b0ba8' // lifeplanner-api (new tenant)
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
param pgServerName = 'psql-lifeplanner-test-ea'
// Dev must not trust production origins. Bicep adds the dev SWA hostname and localhost.
param extraCorsOrigins = []
// Accounts that answer in-app support requests (Entra object ids): dayvunecontact@gmail.com.
param supportOperatorIds = '8119284a-332e-4aab-b603-108a025f48f5'
// Accounts that can open the admin view (users, plans, payments): dayvunecontact@gmail.com.
param adminUserIds = '8119284a-332e-4aab-b603-108a025f48f5'
