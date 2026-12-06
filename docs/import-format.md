# Importing events

In Profile, open **Event imports**. Select **Choose JSON file** to load a `.json` file, or paste a JSON array directly. One batch can contain 1–100 events. Select **Import for review** to submit the batch. Each result references the zero-based row index in the file. Open each pending event to check its details before publishing or rejecting it. To publish the pending list together, choose **Publish all** and confirm the number of events. Imports that have ended or have already been reviewed are skipped. To start over, choose **Reset pending imports** and confirm. This removes the pending entries included in the confirmation so you can upload them again for review. Published and previously rejected entries keep their duplicate protection. A moderator needs separate import access. Set the GitHub Actions secret `IMPORT_USER_IDS` to a JSON array of authorized Auth0 subject IDs, then run **Deploy Azure API**. See the [Azure setup guide](operations/azure-setup.md#2-configure-github-and-auth0).

## Uploading as a service

1. Create an Auth0 machine-to-machine application and authorize it for the Happengo API audience (`https://api.happengo`).
2. Add its `<client_id>@clients` subject to the `IMPORT_USER_IDS` GitHub Actions secret and run **Deploy Azure API**.
3. Request an access token from the Auth0 issuer's `/oauth/token` endpoint using the `client_credentials` grant, the Happengo audience, and the application's client credentials. Keep the client secret in your automation's secret store.
4. Send the JSON array to `POST /v1/admin/imports` with `Authorization: Bearer <access_token>` and `Content-Type: application/json`. The batch enters the pending queue. A human import administrator reviews it in the app.

## JSON format

```json
[
  {
    "title": "Concerto na praça",
    "description": "Apresentação musical aberta ao público.",
    "startAt": "2026-12-19T18:30:00-03:00",
    "endAt": "2026-12-19T20:30:00-03:00",
    "timeZoneId": "America/Sao_Paulo",
    "address": "Praça da Matriz, Santa Luzia, MG",
    "longitude": -43.850,
    "latitude": -19.769,
    "tags": ["Music"],
    "languages": ["pt-BR"],
    "sourceName": "Agenda cultural",
    "sourceUrl": "https://example.org/programacao/concerto",
    "sourceLicense": "CC BY 4.0",
    "organiserName": "Centro Cultural"
  }
]
```

Replace the example date, coordinates and link with verified values. Use ISO 8601 timestamps with an offset and an IANA time zone. The start must be at most 120 days ahead and the end must follow the start. Use longitude between −180 and 180 and latitude between −90 and 90. Use Happengo's existing tags in order, with the primary tag first. The optional languages array accepts en, et, pt-BR, and ru. Use it for languages confirmed by the organizer. Omit it when the event language is unknown. Regular event title and description limits apply. Source and optional public organiser names are capped at 160 characters, and the optional license at 240.

### Fienta cover photos

For a Fienta listing, optionally include `coverPhotoUrl` with the image URL from the listing metadata or Fienta API. Use the Fienta image URL with an organisation file path, such as `https://fienta.com/cf/img/?width=1070&format=jpeg&gcs=true&file=/org/1234/cover.jpg`. Include only artwork the organiser or source permits Happengo to reuse.

Happengo copies supported images up to 5 MB into its own storage. The cover appears in the review queue, then on the event after publication. If the image cannot be downloaded or decoded, the row is still created and its import result reports that the cover was omitted. Re-importing the exact Fienta source URL in the app adds a cover to an existing event if its cover is empty. The result lists it under **Covers added**, and all other event fields are preserved. Service imports can add missing covers to pending events. Already published events require a signed-in import administrator.

## Attribution checklist

- Use open data or verify that the source terms permit reuse.
- Name the source and link directly to the original public HTTPS listing.
- Include license information when applicable.
- Leave out photos, contact details and all other personal data.
- Verify the dates, place and map point before publishing.
