using './main.bicep'

param location = 'northeurope'
param image = 'ghcr.io/brennersta/happengo-api:latest'
param authAuthority = 'https://dev-equhw2rovyslke8n.eu.auth0.com/'
param authAudience = 'https://api.happengo'
param apiManagedCertificateName = ''
param moderatorUserIds = []
param webOrigin = 'https://happengo.app'
