# 0016. Event views and popular Discover list

- Status: Accepted
- Date: 2026-12-02

Preview opens and event detail page opens send explicit view receipts. Fetching events, lists or share links and rendering impressions never writes a receipt. The API applies event read permissions, including token-based access. It excludes opens by the host and deduplicates by event, view kind, viewer key and Europe/Tallinn calendar date.

Receipts identify signed-in viewers with their user UUID and anonymous viewers with an app-generated UUID stored locally. Signing in does not link anonymous history to an account. Receipts store no IP address, user-agent, fingerprint, share token or raw coordinates. The API returns retained totals for both kinds only to owners and moderators.

Discover's popular list sorts by the current attending count plus the number of distinct authenticated viewers and up to 10 anonymous viewers in the last seven days. A viewer contributes one point across both kinds and all dates in that window. Ties use start time and event ID. The map keeps its live-first order. Both apply the same viewport and filters, but the result sets can differ when the page limit truncates either ordering.

## Anonymous budgets and retention

Anonymous view writes also have a 30-request fixed hourly window per remote IP. Each event receives up to 10 anonymous viewer points in the seven-day popularity window. Authenticated distinct viewers and attendees each count fully. The query groups recent distinct viewers and attendees by event, combines their scores, and left joins those scores once to the filtered events. A daily maintenance pass deletes receipts strictly older than 30 days by default, configurable through `EventViews:RetentionDays`. Retention also bounds the receipts included in the owner and moderator totals.
