# Review 0029 — Auth0 and the hosted API

- Expo AuthSession uses Auth0 Universal Login with Authorization Code and PKCE across web, iOS and Android. Public Expo settings identify the Auth0 domain, client and API audience. The shared OpenAPI client sends the access token as Bearer. Hosted builds default to `https://api.happengo.app`, and the Pages demo keeps mock data with sign-in disabled.
- Azure configuration sets the API authority to `https://dev-equhw2rovyslke8n.eu.auth0.com/` and audience to `https://api.happengo`. Redeploys discover the existing CNAME-validated managed certificate and supply its name to the Bicep hostname binding.
- The [Azure setup guide](../../operations/azure-setup.md) records Auth0 callback and origin settings, certificate adoption, and the manual two-account sign-in, create, Discover, and join journey.

Mobile lint, typecheck, and Jest passed (79 tests). The standalone Bicep compiler built the template and parameter file. The branch changes no C# files, so there were no files to format. The live sign-in journey and Azure binding remain unverified. No Azure CLI commands or deployment workflow were run.
