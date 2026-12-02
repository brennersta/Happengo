# 0016. Event views and popular Discover list

- Status: Accepted
- Date: 2026-12-02

Preview opens and event detail page opens send explicit view receipts. Fetching events, lists or share links and rendering impressions never writes a receipt. The API applies event read permissions, including token-based access. It excludes opens by the host and deduplicates by event, view kind, viewer key and Europe/Tallinn calendar date.

Receipts identify signed-in viewers with their user UUID and anonymous viewers with an app-generated UUID stored locally. Signing in does not link anonymous history to an account. Receipts store no IP address, user-agent, fingerprint, share token or raw coordinates. The API returns all-time totals for both kinds only to owners and moderators.

Discover's popular list sorts by the current attending count plus the number of distinct viewer keys in the last seven days. A viewer contributes one point across both kinds and all dates in that window. Ties use start time and event ID. The map keeps its live-first order. Both apply the same viewport and filters, but the result sets can differ when the page limit truncates either ordering.
