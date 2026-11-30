# Set up the Happengo API on Azure

## 1. Prepare Azure

1. In the Azure portal, create or select a subscription and confirm billing and North Europe availability for PostgreSQL Flexible Server and Container Apps.
2. Create a dedicated resource group, for example `rg-happengo-mvp`, in North Europe. In the subscription, register the `Microsoft.App`, `Microsoft.OperationalInsights`, and `Microsoft.DBforPostgreSQL` resource providers before the first release.
3. In Microsoft Entra ID, create a single-tenant app registration for GitHub Actions. Record its application (client) and directory (tenant) IDs. Assign its service principal **Contributor** on the dedicated resource group.
4. In the app registration, add a GitHub Actions federated credential for organization `brennersta`, repository `Happengo`, entity type **Environment**, environment `azure-mvp`. The subject is `repo:brennersta/Happengo:environment:azure-mvp`, the issuer is `https://token.actions.githubusercontent.com`, and the audience is `api://AzureADTokenExchange`.

## 2. Configure GitHub and Auth0

1. Create the `azure-mvp` GitHub environment and restrict it to `main`. Add environment secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, and `AZURE_SUBSCRIPTION_ID` using the IDs from Azure.
2. Add the environment variable `AZURE_RESOURCE_GROUP`. The deployment workflow and Bicep defaults set `Authentication:Authority` to `https://dev-equhw2rovyslke8n.eu.auth0.com/` and `Authentication:Audience` to `https://api.happengo`. The API audience is the Auth0 API identifier. The hosted API address is `https://api.happengo.app`.
3. Leave `MODERATOR_USER_IDS` unset for no moderators. To enable moderation, set it to a JSON array of internal Happengo user IDs. The template maps these to indexed `Moderation__ModeratorUserIds__N` settings. Optionally set `HAPPENGO_WEB_ORIGIN` to the exact HTTPS origin of a real web client for CORS.
4. Wait for **Publish API image** to succeed on main. In GHCR package settings, ensure `ghcr.io/brennersta/happengo-api` is public so the app and migration job can pull without credentials. Public visibility exposes the image contents, so keep credentials out of the build context and image.

## 3. Deploy manually

1. From GitHub Actions, select **Deploy Azure API**, run it on `main`, and approve the environment if approvals are configured. The workflow checks that the image for that exact commit exists, logs in via OIDC, runs ARM what-if, then applies the template. What-if is logged and the same run proceeds to apply.
2. The workflow starts the Container Apps migration job and waits for success. On the first deployment, ingress stays internal with a TCP readiness probe until migration succeeds. The workflow then enables external HTTPS, switches to the `/health` probe, and checks it. For failures, check the migration execution and API replica logs in Azure and rerun once the cause is resolved. Allow for Entra role propagation on the first deployment.
3. The API and migration job each use their Azure system identity as a PostgreSQL Entra admin for this MVP. The migration job creates the schema with EF and grants the runtime identity access to its tables and sequences. The initial EF migration already creates PostGIS before spatial tables. Both PostGIS and pgcrypto are allowlisted because the migration history uses both. The database accepts Azure-origin public connections through the Azure services firewall rule, which covers other Azure subscriptions too. Entra authentication and TLS still apply.
4. Hosted Expo builds default to `EXPO_PUBLIC_API_URL=https://api.happengo.app`. See `apps/mobile/.env.example` for all three public `EXPO_PUBLIC_AUTH0_*` settings and how to use localhost for local development. GitHub Pages uses demo mode and mock data, with Auth0 sign-in disabled.
5. Open Discover in the API-backed build, sign in, and check event creation and reads. Review per-client rate limiting before broader rollout. The template leaves trusted forwarding disabled until the ingress proxy ranges are verified and configured. Behind ingress, the app may see proxy IPs instead of client IPs.

## Custom domain and sign-in

- The deployment workflow reads the managed certificate already bound to `api.happengo.app` and passes its name into Bicep. Bicep declares the HTTPS binding using that certificate. Keep the direct CNAME pointing at the Container App's generated hostname, along with the Azure domain verification TXT record. For a fresh environment, first finish the normal rollout on the generated hostname, then bind the custom domain and issue a CNAME-validated managed certificate in the Azure portal. For direct Bicep deployments targeting the existing environment, pass the managed certificate resource name as `apiManagedCertificateName`.
- In Auth0, configure the public client for Authorization Code with PKCE and token endpoint authentication method **None**. Allow the Refresh Token grant, enable rotation, and allow offline access for the API. Register `happengo://auth/callback` for native development and release builds. For web, register the exact hosted origin with a trailing slash as an allowed callback URL, and add the origin to Allowed Web Origins and Allowed Origins (CORS). Set the same web origin in `HAPPENGO_WEB_ORIGIN` for the API. Repeat for any local browser origin you use for testing. Host the real web build at the origin root.

## Manual Auth0 journey

1. Open a non-demo build on web, iOS and Android. From Profile, sign in with test account A. Confirm Profile loads from the real API and shows the expected display name.
2. Create a public event with open joining, a future start, and a pin in the current Discover viewport. Open Discover and confirm the event appears on the map and its pin opens the preview.
3. Use a separate browser profile or device session for test account B. Sign in, open the same pin, choose Join and confirm the event appears in My Events for B. Use two accounts because the owner cannot join their own event.
4. Confirm the browser's network inspector shows a successful authenticated request to `https://api.happengo.app` carrying a Bearer access token. Check the token audience locally if troubleshooting. Keep the token out of screenshots and logs.
5. Open the GitHub Pages demo. Confirm sample data is shown and there is no Auth0 sign-in action.

## Cost and teardown

Budget roughly **US$27–30/month** as an initial planning estimate. Confirm North Europe pricing in the [Azure pricing calculator](https://azure.microsoft.com/en-us/pricing/calculator/) with B1ms, 32 GiB storage, one minimum Container Apps replica and your expected logs and traffic. Actual costs vary with usage, region, offer, and taxes.

To tear down, export or back up any data you need, then delete the dedicated resource group from the Azure portal. This deletes the database, app, migration job, and workspace. Remove the GitHub environment credentials and the Entra app registration if it was created solely for Happengo. GHCR package retention is managed separately.
