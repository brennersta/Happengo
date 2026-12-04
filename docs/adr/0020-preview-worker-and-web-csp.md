# ADR 0020 – Link previews and web security headers

Status: CSP enforced as of 2026-12-04.

Cloudflare Pages can enrich Open Graph previews for event links without pre-rendering the Expo app. The worker recognizes crawler User-Agents and serves everyone else the static shell with its asset caching headers. Event responses vary by User-Agent.

The worker makes an anonymous event-detail request with a 1.5-second timeout and manual redirect handling. Only public, valid event metadata is inserted into the HTML, with attribute escaping and an HTTPS image or the Happengo icon. Requests carrying a share token bypass metadata lookup entirely. A public preview's metadata is cached at the Cloudflare location for five minutes under the canonical event URL. Failed and private lookups return the plain shell and are never cached by the worker. A previously public preview can remain in that location's cache until its five-minute TTL expires.

The event-detail GET currently has no endpoint rate limit. Other read policies use the remote IP for anonymous requests and remain unchanged. If a limit is added to the event-detail GET, Cloudflare worker traffic sharing egress IPs can hit the same budget. Keep the existing limits and avoid treating a caller-supplied header as trusted identity.

## Enforced directives

The export emits Pages `_headers` for static routes and embeds the same values in worker responses. The policy has no report endpoint.

| Directive | Reason |
| --- | --- |
| `default-src 'self'` | Use same-origin assets unless explicitly allowed. |
| `base-uri 'self'` | Keep relative asset resolution on the app's origin. |
| `object-src 'none'` | The app uses no plug-in objects. |
| `frame-ancestors 'none'` | Prevent other sites from framing Happengo. |
| `form-action 'self' https://login.happengo.app` | Allow app forms and the configured Auth0 login origin. |
| `script-src 'self' 'unsafe-inline'` | Expo exports first-party scripts and can emit inline bootstrapping. |
| `style-src 'self' 'unsafe-inline'` | Expo and React Native Web use inline styling. |
| `connect-src` | Allow same-origin requests, the API, Auth0 discovery and token exchange, Photon search, OpenFreeMap style, tile, glyph and sprite requests, Azure Blob uploads, and `blob:` requests from MapLibre and local photo handling. |
| `img-src` | Allow same-origin, data and blob images, OpenFreeMap assets and Azure Blob photo reads. |
| `font-src 'self' data:` | Allow packaged Expo fonts and embedded font data. Map glyphs are fetched by MapLibre through `connect-src`. |
| `child-src blob:` | Allow blob workers in browsers that use the legacy fallback for `worker-src`. |
| `worker-src 'self' blob:` | Allow bundled workers and MapLibre's blob worker. |

The default map style, vector TileJSON, raster tiles, glyphs and sprites use `tiles.openfreemap.org`. The worker script is exported under `/maplibre/`. MapLibre also creates blob URLs at runtime. The client redirects into Auth0's hosted login page and does not load an Auth0 CDN script on the app origin. Photo selection uses the file library; Pages disables camera and microphone and permits same-origin geolocation. It also sends `nosniff` and `strict-origin-when-cross-origin`.

Before switching to enforcement on 2026-12-04, Brenner checked production in Chrome with the report-only policy. Login, map, event details, photo upload, and event creation yielded no CSP violations. After deployment, repeat those checks in the DevTools Console and report any CSP violations or blocked resources to Atlas.

To roll back, set `CSP_ENFORCE = false` in `apps/mobile/scripts/web-security-headers.mjs` and redeploy web. The shared export changes both Pages and worker responses back to report-only.

In a follow-up, replace inline bootstrapping with external scripts or build-generated hashes where practical. Consider response nonces for dynamic inline scripts and audit React Native Web inline styling separately before removing the inline allowances.
