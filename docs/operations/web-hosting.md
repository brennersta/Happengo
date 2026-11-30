# Production web hosting

The production site uses Cloudflare Pages at `https://happengo.app` and talks to the Azure API at `https://api.happengo.app`. GitHub Pages continues to serve the mocked demo.

## Set up Cloudflare and GitHub

1. Add the `happengo.app` DNS zone to the Cloudflare account that owns the Pages project. In **Workers & Pages**, create a Pages **Direct Upload** project named `happengo-web` with production branch `main`. GitHub Actions builds and uploads the assets.
2. In the Pages project, open **Custom domains**, add `happengo.app`, and complete DNS and HTTPS verification. Keep the existing DNS records for the Azure API subdomain.
3. Create a scoped Cloudflare API token with **Account → Cloudflare Pages → Edit**, limited to the account that owns the project. Copy the account ID.
4. In GitHub, create the `cloudflare-pages` environment and restrict it to `main`. Add the token as `CLOUDFLARE_API_TOKEN` and account ID as `CLOUDFLARE_ACCOUNT_ID`. The **Deploy Happengo web** workflow runs on eligible pushes to `main` or can be run manually from `main`.

## Connect Auth0 and the API

1. In Auth0, add `https://happengo.app/` to **Allowed Callback URLs** and `https://happengo.app` to **Allowed Web Origins** and **Allowed Origins (CORS)**. Use the custom domain for testing sign-in. The Pages preview address needs its own settings if you intend to sign in there.
2. The API allows `https://happengo.app` by default. If Azure's GitHub environment sets `HAPPENGO_WEB_ORIGIN`, include the production origin in the comma-separated list. See the [Azure setup guide](azure-setup.md).
3. After deployment, open the root domain and refresh an event detail or profile URL directly. The Expo single-page export omits a root `404.html` in the Cloudflare upload, so Pages serves `index.html` for unmatched routes and Expo Router handles the URL. Then run the [manual Auth0 journey](azure-setup.md#manual-auth0-journey).

References: [Cloudflare Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) and [Pages serving behavior](https://developers.cloudflare.com/pages/configuration/serving-pages/).
