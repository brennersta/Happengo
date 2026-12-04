# ADR 0021 — Review imported public events before publication

## Decision

A signed-in import administrator may upload a hand-curated JSON batch of up to 100 public events. Import rights use a separate allowlist of authenticated subject IDs (`Admin:ImportUserIds`), supplied on Azure by the `IMPORT_USER_IDS` GitHub Actions secret. Moderation privileges alone grant no import access.

An Auth0 machine-to-machine application authorized for the Happengo API audience can use client credentials to upload pending events. Its `<client_id>@clients` subject must be in `IMPORT_USER_IDS`. The service can only upload batches and has no Happengo user account. Its audit entries record an actorless service import without storing the client ID. Listing, publishing, and rejecting require a human import administrator.

Each accepted row starts pending. An import administrator publishes or rejects individual rows. Public APIs, map listings, share previews and counts see only published rows. On publication, an imported event follows the same time and expiry rules as a regular event. Imports and review decisions are recorded in the existing moderation audit log.

Imported events have no account or host. They carry a source name and public HTTPS link, using the URL validation from ADR 0019. License and public organiser names are optional. Imported events are for display, and visitors can still report them as events.

Batches supply their own coordinates and use the existing event limits and tags. A source URL match or a normalized title and matching start time within 100 meters skips the row. The importer returns created, skipped and invalid outcomes by input index.

## Privacy and attribution

Use only open or permitted sources and link back. Store public event information only. Exclude photos, private organiser information, contact details and other personal data. The importer does not scrape, geocode or fetch source content. See [the import format](../import-format.md).
