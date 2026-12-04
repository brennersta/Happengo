# 0005. Authentication

- Status: Accepted
- Date: 2026-11-23

## Context

Anyone can open the map and read public events that have not ended. Creating an event, attending, photos, friends, reports, and profile changes require a signed-in user. The product asks for Google sign-in, and an iOS app needs Apple sign-in. The previous app redirected to a hosted login and kept an access token in `localStorage`. The API should survive a change of vendor.

Microsoft Entra External ID and Auth0 were both considered. Entra External ID has a larger core free tier and sits next to the Azure bill. Auth0 has the simpler setup for a first project and a native Apple sign-in path. Brenner chose on 2026-11-23.

## Decision

Use Auth0 as the managed OIDC provider, with Google and Apple as social connections. Entra External ID remains the considered alternative and was not selected. No Auth0 tenant, application, API, or secret is created by this decision.

The Expo client uses the authorization code flow with PKCE. It sends the API audience as the OIDC `audience` parameter, which is what Auth0 requires for an access token. On iOS and Android the refresh token is stored in `expo-secure-store`. On web, only the refresh token persists in `localStorage` by default. Set `EXPO_PUBLIC_WEB_SESSION_STORAGE=memory` when building the web app to keep it in memory instead. Access and ID tokens stay in memory. Web Locks serialize rotation across tabs, with a browser storage lease on older browsers. Storage events propagate sign-out.

Happengo uses `login.happengo.app` as its canonical Auth0 domain so users see the Happengo name on the login page and can recognize where they are signing in. The canonical token issuer is `https://login.happengo.app/`. Expo discovers metadata from the domain without the trailing slash.

The API stays IdP-agnostic. It uses ASP.NET Core JwtBearer, takes `Authority` and `Audience` from configuration, and validates signatures against the provider's JWKS. A user row is found or created by the pair `(issuer, sub)` ([ADR 0003](0003-data-model.md)). Nothing in the API names Auth0.

Public discovery and public event reads accept anonymous callers. Every other route requires a bearer access token.

## Consequences

Browser storage is accessible to scripts on the origin. XSS can expose a usable refresh token until expiration or rotation and reuse detection revoke it. Configure rotation with reuse detection and keep access tokens short-lived. CSP remains in report-only and permits MapLibre’s blob connections. See [ADR 0020](0020-preview-worker-and-web-csp.md) for the policy and the inline script and style allowances.

After the web deployment, open DevTools Console and keep logs across navigation. Sign in, load and move the map, open an event, upload a photo, and create an event. Confirm that there are no `connect-src` reports for `blob:` during map use. Check for violations labeled report-only or referring to `Content-Security-Policy-Report-Only` and send their directive and blocked origin to Atlas. After resolving the reported violations and verifying the same flows, change the header name to `Content-Security-Policy` in the shared export configuration.

- An issuer cutover must account for existing user rows. Happengo looks up users by issuer and subject, so users signed in under the previous issuer will get separate accounts unless their existing mappings are migrated. Existing sessions issued under the previous domain must sign in again. Coordinate the API authority and web rollout.

- Moving to Entra External ID later is configuration and app registration, plus a user migration, because identity is keyed by `(iss, sub)`.
- Google and Apple are connections on Auth0. The API does not verify Google or Apple tokens itself.
- Tests inject a test principal. They do not call Auth0.
- The public GitHub Pages demo does not use Auth0. It signs in a fake demo user in the browser and stores nothing.

## Open

- See the [Azure setup guide](../operations/azure-setup.md) for the live Auth0 configuration and callback allowlists.
- Silent Auth0 authentication or an HttpOnly session cookie may replace web refresh-token storage in a future change.
