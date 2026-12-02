# 0008. Image storage

- Status: Accepted
- Date: 2026-11-16
- Amended: 2026-12-02

## Context

The original cover flow used a client upload SAS. The app supplied the content type and was responsible for compression. Camera images can contain location and other metadata. The API mediates gallery uploads so the server controls what is stored.

## Decision

Use the existing private Azure Blob container. Each event holds up to ten photos across all uploaders. Hidden photos occupy slots. Upload order sets the cover for each reader to their first visible photo. Deletion promotes the next visible photo.

The host and users with Attendance `attending` can add photos until 24 hours after the event ends, while it is uncancelled and photos are enabled. The uploader can delete their own photo, the host can delete any photo on their event, and moderators can remove a photo with an audit record. Stopping attendance does not remove existing photos. There is no per-uploader quota.

The app compresses JPEG before sending one photo per request. The API caps requests at 5 MB and runs at most two image jobs per process. It validates image signatures and dimensions, decodes the first frame, applies orientation, composites onto white and re-encodes as JPEG quality 82. The full image has a maximum edge of 1,600 pixels and the thumbnail 480 pixels. Re-encoding from pixels discards metadata including EXIF and GPS. SkiaSharp and its Linux native assets use the MIT license.

Read SAS URLs use a common 15-minute time slot. They start five minutes before the slot and expire 30 minutes after it begins. The maximum remaining exposure for an issued URL is 30 minutes. Visibility is rechecked before a new SAS is minted. `photosEnabled` and `commentsEnabled` hide the corresponding content from other readers and disable creation. The host keeps management access and can re-enable content without losing it.

The upload and delete budget is 60 operations per signed-in user per 60 seconds. A full new gallery makes ten uploads. Replacing ten photos takes ten deletes and ten uploads. The event-wide cap remains ten regardless of how many people upload. The app retries a 429 or 503 once, honoring Retry-After.

## Consequences

The API handles upload bytes without a new service. Legacy cover blobs migrate to photo position zero. The old cover column remains for one release. Blob pairs are deleted after a photo removal or after a failed insert. Failed cleanup is logged with the blob name. Future account deletion must handle the user's stored blobs. A lifecycle rule can be considered if orphans become material. Separate album photos remain future work.

Profile photos share the private `event-photos` container under `avatars/`. They use the same upload guard and semaphore as event photos, with metadata-free square JPEGs at 512 and 128 pixels. Read URLs use the same 15-minute slots. See [ADR 0015](0015-profiles-verification.md).
