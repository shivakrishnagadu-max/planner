// My Life Planner — Azure infrastructure (one resource group per environment).
//
//   az deployment group create -g rg-lifeplanner-dev -f infra/main.bicep -p infra/main.dev.bicepparam
//
// Identity model: the Function App uses its SYSTEM-ASSIGNED MANAGED IDENTITY for Storage,
// PostgreSQL (Entra auth), Azure OpenAI, Speech and Key Vault. No keys or connection strings are
// stored in app settings; the only app secret (assistant action signing key) lives in Key Vault.

targetScope = 'resourceGroup'

@allowed(['dev', 'prod', 'test'])
param env string
param location string = resourceGroup().location
@description('Short unique suffix for globally-unique names.')
param suffix string = uniqueString(resourceGroup().id)
param appName string = 'lifeplanner'

@description('Entra External ID issuer, e.g. https://<tenant>.ciamlogin.com/<tenant-id>/v2.0')
param entraIssuer string
@description('API app registration client id (audience).')
param entraAudience string

@description('Object id + display name of the Entra user/group that administers PostgreSQL.')
param pgAdminObjectId string
param pgAdminPrincipalName string
@allowed(['User', 'Group', 'ServicePrincipal'])
param pgAdminPrincipalType string = 'Group'
@description('Region for PostgreSQL and the Function App (kept together so queries stay fast). Some subscriptions cannot create low-cost PostgreSQL in every region.')
param computeLocation string = location
@description('PostgreSQL server name; change it if a failed create has left the default name reserved.')
param pgServerName string = 'psql-${appName}-${env}-${suffix}'
@description('PostgreSQL compute size for dev (Burstable). Some subscriptions cannot create Standard_B1ms in some regions.')
param pgDevSku string = 'Standard_B1ms'
@description('PostgreSQL availability zone (1, 2 or 3); empty lets Azure choose.')
param pgAvailabilityZone string = ''

param deployOpenAi bool = true
param openAiModel string = 'gpt-4.1-mini'
param openAiModelVersion string = '2025-04-14'
param openAiCapacity int = 30
@description('Region for Azure OpenAI; some regions only offer the models on provisioned (reserved) capacity.')
param openAiLocation string = location
param deploySpeech bool = true

@description('Default-deny network ACLs on Storage/Key Vault/OpenAI/Speech (AzureServices bypass). Keep false until Function outbound path is verified in dev; see docs/network-cutover.md.')
param networkDefaultDeny bool = false
@description('PostgreSQL public network access. Disabling requires VNet/private access first or the API and pipeline migrations lose DB access.')
@allowed(['Enabled', 'Disabled'])
param pgPublicNetworkAccess string = 'Enabled'
@description('Email receiver for operational alerts.')
param alertEmail string = 'dayvunecontact@gmail.com'

@description('Static Web Apps region: one of westus2, centralus, eastus2, westeurope, eastasia.')
param swaLocation string = 'westeurope'

@description('Turn on the daily WhatsApp message. First add the Key Vault secrets whatsapp-access-token, whatsapp-app-secret and whatsapp-verify-token.')
param enableWhatsApp bool = false
@description('Meta phone number id of the WhatsApp business number (an id, not the number).')
param whatsAppPhoneNumberId string = ''
@description('WhatsApp business number with country code, digits only.')
param whatsAppBusinessNumber string = ''

@description('Extra CORS origins (e.g. a custom domain). The Static Web App URL is always allowed.')
param extraCorsOrigins array = []

@description('Comma-separated Entra object ids of the accounts that answer in-app support requests. Empty: the app shows the support email instead.')
param supportOperatorIds string = ''
@description('Comma-separated Entra object ids of the accounts that can open the admin view (users, plans, payments). Empty: nobody.')
param adminUserIds string = ''

var isProd = env == 'prod'
var base = '${appName}-${env}'
var tags = { app: appName, env: env }

// ---------- monitoring ----------
resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'log-${base}-${suffix}'
  location: location
  tags: tags
  properties: { sku: { name: 'PerGB2018' }, retentionInDays: isProd ? 90 : 30 }
}

resource insights 'Microsoft.Insights/components@2020-02-02' = {
  name: 'appi-${base}-${suffix}'
  location: location
  kind: 'web'
  tags: tags
  properties: { Application_Type: 'web', WorkspaceResourceId: logs.id, DisableLocalAuth: false }
}

// ---------- storage (Functions host, photos, queues) ----------
resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: take('st${appName}${env}${suffix}', 24)
  location: location
  tags: tags
  kind: 'StorageV2'
  sku: { name: isProd ? 'Standard_ZRS' : 'Standard_LRS' }
  properties: {
    minimumTlsVersion: 'TLS1_2'
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false // identity-only access
    supportsHttpsTrafficOnly: true
    defaultToOAuthAuthentication: true
    networkAcls: { bypass: 'AzureServices', defaultAction: networkDefaultDeny ? 'Deny' : 'Allow' }
  }
}

resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
  properties: {
    deleteRetentionPolicy: { enabled: true, days: isProd ? 30 : 7 }
    containerDeleteRetentionPolicy: { enabled: true, days: isProd ? 30 : 7 }
    isVersioningEnabled: isProd
    cors: {
      corsRules: [
        {
          allowedOrigins: concat(['https://${swa.properties.defaultHostname}'], extraCorsOrigins, isProd ? [] : ['http://localhost:5173'])
          allowedMethods: ['GET', 'HEAD']
          allowedHeaders: ['*']
          exposedHeaders: ['*']
          maxAgeInSeconds: 3600
        }
      ]
    }
  }
}

resource photosContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobService
  name: 'photos'
  properties: { publicAccess: 'None' }
}

resource deployContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobService
  name: 'deployments'
  properties: { publicAccess: 'None' }
}

resource queueService 'Microsoft.Storage/storageAccounts/queueServices@2023-05-01' = {
  parent: storage
  name: 'default'
}

resource diaryQueue 'Microsoft.Storage/storageAccounts/queueServices/queues@2023-05-01' = {
  parent: queueService
  name: 'diary-summaries'
}

// ---------- Key Vault ----------
resource vault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: take('kv-${appName}-${env}-${suffix}', 24)
  location: location
  tags: tags
  properties: {
    tenantId: subscription().tenantId
    sku: { family: 'A', name: 'standard' }
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 90
    enablePurgeProtection: isProd ? true : null
    publicNetworkAccess: 'Enabled'
    networkAcls: { bypass: 'AzureServices', defaultAction: networkDefaultDeny ? 'Deny' : 'Allow' }
  }
}

// ---------- PostgreSQL Flexible Server (Entra auth only) ----------
resource pg 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: pgServerName
  location: computeLocation
  tags: tags
  sku: { name: pgDevSku, tier: 'Burstable' } // Lean launch size for dev and prod; scale up when paying-user load requires it
  properties: {
    version: '17'
    availabilityZone: empty(pgAvailabilityZone) ? null : pgAvailabilityZone
    storage: { storageSizeGB: isProd ? 64 : 32, autoGrow: 'Enabled' }
    backup: { backupRetentionDays: 7, geoRedundantBackup: isProd ? 'Enabled' : 'Disabled' }
    highAvailability: { mode: 'Disabled' } // Enable zone-redundant HA when revenue/load justifies the standby cost
    authConfig: { activeDirectoryAuth: 'Enabled', passwordAuth: 'Disabled', tenantId: subscription().tenantId }
    network: { publicNetworkAccess: pgPublicNetworkAccess }
  }
}

resource pgAdmin 'Microsoft.DBforPostgreSQL/flexibleServers/administrators@2024-08-01' = {
  parent: pg
  name: pgAdminObjectId
  properties: { principalName: pgAdminPrincipalName, principalType: pgAdminPrincipalType, tenantId: subscription().tenantId }
}

resource pgDb 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: pg
  name: 'lifeplanner'
  properties: { charset: 'UTF8', collation: 'en_US.utf8' }
  dependsOn: [pgAdmin] // PostgreSQL accepts one change at a time, so these run in sequence
}

resource pgExtensions 'Microsoft.DBforPostgreSQL/flexibleServers/configurations@2024-08-01' = {
  parent: pg
  name: 'azure.extensions'
  properties: { value: 'PGCRYPTO,PG_TRGM', source: 'user-override' }
  dependsOn: [pgDb]
}

// Allow Azure-hosted services (Functions Flex outbound). For stricter isolation use VNet integration + private endpoint.
resource pgAllowAzure 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2024-08-01' = if (pgPublicNetworkAccess == 'Enabled') {
  parent: pg
  name: 'AllowAzureServices'
  properties: { startIpAddress: '0.0.0.0', endIpAddress: '0.0.0.0' }
  dependsOn: [pgExtensions]
}

// ---------- AI ----------
resource openai 'Microsoft.CognitiveServices/accounts@2024-10-01' = if (deployOpenAi) {
  name: 'oai-${base}-${suffix}'
  location: openAiLocation
  tags: tags
  kind: 'OpenAI'
  sku: { name: 'S0' }
  properties: { customSubDomainName: 'oai-${base}-${suffix}', publicNetworkAccess: 'Enabled', disableLocalAuth: true, networkAcls: { defaultAction: networkDefaultDeny ? 'Deny' : 'Allow' } }
}

resource openaiDeployment 'Microsoft.CognitiveServices/accounts/deployments@2024-10-01' = if (deployOpenAi) {
  parent: openai
  name: openAiModel
  sku: { name: 'GlobalStandard', capacity: openAiCapacity }
  properties: { model: { format: 'OpenAI', name: openAiModel, version: openAiModelVersion } }
}

resource speech 'Microsoft.CognitiveServices/accounts@2024-10-01' = if (deploySpeech) {
  name: 'spch-${base}-${suffix}'
  location: location
  tags: tags
  kind: 'SpeechServices'
  sku: { name: isProd ? 'S0' : 'F0' }
  properties: { customSubDomainName: 'spch-${base}-${suffix}', publicNetworkAccess: 'Enabled', disableLocalAuth: true, networkAcls: { defaultAction: networkDefaultDeny ? 'Deny' : 'Allow' } }
}

// ---------- frontend ----------
resource swa 'Microsoft.Web/staticSites@2023-12-01' = {
  name: 'stapp-${base}-${suffix}'
  location: swaLocation // SWA has a limited region list; content is served from the global edge
  tags: tags
  sku: { name: isProd ? 'Standard' : 'Free', tier: isProd ? 'Standard' : 'Free' }
  properties: {}
}

// ---------- Functions (Flex Consumption) ----------
resource plan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: 'asp-${base}-${suffix}'
  location: computeLocation
  tags: tags
  kind: 'functionapp'
  sku: { tier: 'FlexConsumption', name: 'FC1' }
  properties: { reserved: true }
}

var funcName = 'func-${base}-${suffix}'

resource func 'Microsoft.Web/sites@2024-04-01' = {
  name: funcName
  location: computeLocation
  tags: tags
  kind: 'functionapp,linux'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: {
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      cors: { allowedOrigins: concat(['https://${swa.properties.defaultHostname}'], extraCorsOrigins, isProd ? [] : ['http://localhost:5173']), supportCredentials: false }
      appSettings: concat([
        { name: 'AzureWebJobsStorage__accountName', value: storage.name }
        { name: 'AzureWebJobsStorage__credential', value: 'managedidentity' }
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: insights.properties.ConnectionString }
        { name: 'APP_ENV', value: isProd ? 'production' : 'development' }
        { name: 'AUTH_MODE', value: 'entra' }
        { name: 'ENTRA_ISSUER', value: entraIssuer }
        { name: 'ENTRA_AUDIENCE', value: entraAudience }
        { name: 'PGHOST', value: pg.properties.fullyQualifiedDomainName }
        { name: 'PGPORT', value: '5432' }
        { name: 'PGDATABASE', value: 'lifeplanner' }
        { name: 'PGUSER', value: funcName } // the managed identity's PostgreSQL role name
        { name: 'PG_USE_ENTRA', value: 'true' }
        { name: 'PGSSLMODE', value: 'require' }
        { name: 'STORAGE_ACCOUNT_URL', value: storage.properties.primaryEndpoints.blob }
        { name: 'PHOTOS_CONTAINER', value: 'photos' }
        { name: 'AZURE_OPENAI_ENDPOINT', value: deployOpenAi ? openai!.properties.endpoint : '' }
        { name: 'AZURE_OPENAI_DEPLOYMENT', value: deployOpenAi ? openAiModel : '' }
        { name: 'AZURE_SPEECH_REGION', value: deploySpeech ? location : '' }
        { name: 'AZURE_SPEECH_RESOURCE_ID', value: deploySpeech ? speech!.id : '' }
        { name: 'SUPPORT_OPERATOR_IDS', value: supportOperatorIds }
        { name: 'ADMIN_USER_IDS', value: adminUserIds }
        { name: 'ASSISTANT_ACTION_SECRET', value: '@Microsoft.KeyVault(VaultName=${vault.name};SecretName=assistant-action-secret)' }
      ], enableWhatsApp ? [
        { name: 'WHATSAPP_PHONE_NUMBER_ID', value: whatsAppPhoneNumberId }
        { name: 'WHATSAPP_BUSINESS_NUMBER', value: whatsAppBusinessNumber }
        { name: 'WHATSAPP_ACCESS_TOKEN', value: '@Microsoft.KeyVault(VaultName=${vault.name};SecretName=whatsapp-access-token)' }
        { name: 'WHATSAPP_APP_SECRET', value: '@Microsoft.KeyVault(VaultName=${vault.name};SecretName=whatsapp-app-secret)' }
        { name: 'WHATSAPP_VERIFY_TOKEN', value: '@Microsoft.KeyVault(VaultName=${vault.name};SecretName=whatsapp-verify-token)' }
      ] : [])
    }
    functionAppConfig: {
      deployment: {
        storage: { type: 'blobContainer', value: '${storage.properties.primaryEndpoints.blob}deployments', authentication: { type: 'SystemAssignedIdentity' } }
      }
      scaleAndConcurrency: { maximumInstanceCount: isProd ? 40 : 10, instanceMemoryMB: 2048 }
      runtime: { name: 'node', version: '22' }
    }
  }
  dependsOn: [deployContainer]
}

// ---------- role assignments for the Function App identity ----------
var roles = {
  blobDataOwner: 'b7e6dc6d-f1e8-4753-8033-0f276bb0955b' // blobs + user-delegation SAS + Functions host
  queueDataContributor: '974c5e8b-45b9-4653-ba55-5f855dd0fb88'
  tableDataContributor: '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3'
  kvSecretsUser: '4633458b-17de-408a-b874-0445c86b69e6'
  openAiUser: '5e0bd9bd-7b93-4f28-af87-19fc36ad61bd'
  cognitiveUser: 'a97b65f3-24c7-4388-baec-2e87135dc908'
  monitoringPublisher: '3913510d-42f4-4e42-8a64-420c390055eb'
}

resource raBlob 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: storage
  name: guid(storage.id, func.id, roles.blobDataOwner)
  properties: { roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.blobDataOwner), principalId: func.identity.principalId, principalType: 'ServicePrincipal' }
}
resource raQueue 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: storage
  name: guid(storage.id, func.id, roles.queueDataContributor)
  properties: { roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.queueDataContributor), principalId: func.identity.principalId, principalType: 'ServicePrincipal' }
}
resource raTable 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: storage
  name: guid(storage.id, func.id, roles.tableDataContributor)
  properties: { roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.tableDataContributor), principalId: func.identity.principalId, principalType: 'ServicePrincipal' }
}
resource raKv 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: vault
  name: guid(vault.id, func.id, roles.kvSecretsUser)
  properties: { roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.kvSecretsUser), principalId: func.identity.principalId, principalType: 'ServicePrincipal' }
}
resource raOpenAi 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (deployOpenAi) {
  scope: openai
  name: guid(openai.id, func.id, roles.openAiUser)
  properties: { roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.openAiUser), principalId: func.identity.principalId, principalType: 'ServicePrincipal' }
}
resource raSpeech 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (deploySpeech) {
  scope: speech
  name: guid(speech.id, func.id, roles.cognitiveUser)
  properties: { roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.cognitiveUser), principalId: func.identity.principalId, principalType: 'ServicePrincipal' }
}
resource raMonitor 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: insights
  name: guid(insights.id, func.id, roles.monitoringPublisher)
  properties: { roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.monitoringPublisher), principalId: func.identity.principalId, principalType: 'ServicePrincipal' }
}

// ---------- alerts ----------
resource alertGroup 'Microsoft.Insights/actionGroups@2023-01-01' = {
  name: 'ag-${base}'
  location: 'global'
  tags: tags
  properties: {
    groupShortName: take('dv-${env}', 12)
    enabled: true
    emailReceivers: [{ name: 'Dayvune contact', emailAddress: alertEmail, useCommonAlertSchema: true }]
  }
}

resource failuresAlert 'Microsoft.Insights/metricAlerts@2018-03-01' = {
  name: 'alert-${base}-http5xx'
  location: 'global'
  tags: tags
  properties: {
    severity: 2
    enabled: true
    scopes: [insights.id]
    evaluationFrequency: 'PT5M'
    windowSize: 'PT15M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [{ name: 'failedRequests', metricNamespace: 'Microsoft.Insights/components', metricName: 'requests/failed', operator: 'GreaterThan', threshold: 10, timeAggregation: 'Count', criterionType: 'StaticThresholdCriterion' }]
    }
    actions: [{ actionGroupId: alertGroup.id }]
  }
}

output functionAppName string = func.name
output functionAppUrl string = 'https://${func.properties.defaultHostName}'
output functionPrincipalId string = func.identity.principalId
output staticWebAppName string = swa.name
output staticWebAppUrl string = 'https://${swa.properties.defaultHostname}'
output postgresHost string = pg.properties.fullyQualifiedDomainName
output keyVaultName string = vault.name
output storageAccountName string = storage.name
output appInsightsConnectionString string = insights.properties.ConnectionString

// ---------- diagnostic settings (existing Log Analytics workspace) ----------
resource funcDiag 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  scope: func
  name: 'to-log-analytics'
  properties: {
    workspaceId: logs.id
    logs: [{ category: 'FunctionAppLogs', enabled: true }]
    metrics: [{ category: 'AllMetrics', enabled: true }]
  }
}

resource vaultDiag 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  scope: vault
  name: 'to-log-analytics'
  properties: {
    workspaceId: logs.id
    logs: [{ category: 'AuditEvent', enabled: true }]
    metrics: [{ category: 'AllMetrics', enabled: true }]
  }
}

resource pgDiag 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  scope: pg
  name: 'to-log-analytics'
  properties: {
    workspaceId: logs.id
    logs: [{ category: 'PostgreSQLLogs', enabled: true }]
    metrics: [{ category: 'AllMetrics', enabled: true }]
  }
}
