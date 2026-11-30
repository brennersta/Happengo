# Review 0030 — Production web hosting

- Added the Cloudflare Pages workflow for `happengo-web`. It exports Expo with Auth0 and the live API, then uploads the SPA from `main`. The upload has no root `404.html`, enabling Pages to serve `index.html` for deep links. The GitHub Pages demo workflow is unchanged.
- ASP.NET Core owns CORS. Azure passes `HAPPENGO_WEB_ORIGIN` through as comma-separated origins and defaults to `https://happengo.app`. The API trims entries and handles preflight before authentication.
- The Azure redeploy workflow reads ingress from `az containerapp show` for `happengo-api`. It requires a nonempty managed certificate binding for `api.happengo.app` before what-if or apply.
- See the [Cloudflare Pages setup](../../operations/web-hosting.md) and [Azure setup guide](../../operations/azure-setup.md).

## Validation

- `dotnet format backend/Happengo.sln --no-restore --include` and the scoped `--verify-no-changes` passed for the changed `HappengoServices.cs`.
- Mobile lint, typecheck, and Jest passed (79 tests). The production Expo web export produced `index.html` with no root `404.html`. Standalone Bicep built the template and parameter file.
- No Azure CLI or Wrangler commands were run, and neither deployment workflow was triggered.
