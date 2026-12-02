# Moderation, admin stats and event galleries

## Scope

Reports cover events, incidents, comments, photos and users. Three open reports auto-hide an event, comment or photo. Moderators can restore content, resolve reports, remove photos and suspend users. Priority activity appears in the app. Admin stats aggregate activity, events, attendance, incidents, photos and reports.

Events can hold up to ten photos. The host and attending users can add photos before the upload window closes. Hosts can switch photos and comments off without deleting them. My Events divides created and participated events into upcoming and past sections for photo recap.

## Data and privacy

The migration adds suspension and last-seen fields, report resolution, moderation sources, event content switches and the photo table. It backfills covers and moderator-hidden events. Reporters are never identified in the queue. Stats contain aggregate counts. Gallery reads follow event visibility, the host switches and photo moderation. Previously issued SAS URLs expire within 30 minutes.

## Validation

The API contract, generated TypeScript client, migration, backend suites and app checks cover the respective layers. The migration and storage roles are applied by the existing API release process. The web release follows the API so it uses the new upload routes.
