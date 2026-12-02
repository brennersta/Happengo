# 0007. Privacy enforcement

- Status: Accepted
- Date: 2026-11-16

## Context

Visibility, the past-event lock, and album access were enforced in the old React client. A guessed event id opened a live friends-only or unlisted event. Happengo's rules are the product, and they have to hold for a direct URL and a raw blob URL. Past events stay out of public discovery. The owner can always see their own events.

## Decision

Enforcement is server-side only. The client is not a security boundary.

Every event read goes through one composable filter, `VisibleTo(viewer)`:

| Case | Rule |
|---|---|
| Public | Visible while `now < end_at` |
| Unlisted | Never on the map. Readable only by presenting the event's 128-bit `share_token` |
| Friends-only | The owner, plus the owner's friends. Invited friend tags narrow that audience ([ADR 0011](0011-friendships.md)) |
| Past | Locked to the owner and to Attendance `attending` |
| Owner | The owner always sees their own events |

The rows compose. An ended event of any visibility is readable by the owner and by `attending` only. Unlisted is never a map result. A share token reads an unlisted event that has not ended, on the direct read, and the owner does not need the token for their own event. The friends-only audience is applied only inside `VisibleTo` ([ADR 0011](0011-friendships.md)).

`Interested`, `requested`, `rejected`, and `cancelled` do not count as attending. A friendship grants friends-only access only when the mutual row exists ([ADR 0003](0003-data-model.md)). Opening a share link does not insert Attendance and does not put the event on the map.

Mutations use resource-based authorization policies: create, edit, delete, attend, approve, reject, cancel, upload, and delete photo.

Attendee identities are not a public list. A signed-in reader may see counts and up to three friends' avatars.

A table-driven test matrix is required. Minimum axes: anonymous, stranger, owner, invited friend, other friend, share-token holder; each visibility; live and ended; map query and direct read. `Interested` and non-`attending` states must fail album and past-event access.

Changes to this policy need the identity owner's CLEAR.

## Consequences

- `GET /v1/events` and event-by-id call the same filter, plus the share-token path for unlisted reads.
- The owner-only share-link GET reveals the current unlisted token from `events.owner_share_token`. Map and direct-read visibility rules stay the same. Presented tokens are matched by SHA-256 in `share_token_hash`.
- Unlisted events are absent from the map for every caller, including the owner. The owner reaches them from My Events.
- Album bytes follow the same people as the past and album rules ([ADR 0008](0008-image-storage.md)).
- Moderation visibility is part of `VisibleTo` and the token path. An owner may read a hidden event from My Events or detail, but it stays off Discover.
- Suspended users' public and unlisted events are visible only to their owners. Their friends-only events retain their existing audience. A suspended author's comments remain visible only to the author. A suspended uploader's photos remain accessible to the uploader and host, with a hidden state. These checks occur at read time.
- The host's `photosEnabled` and `commentsEnabled` switches are read-time visibility rules. Other readers receive no URLs for disabled photos and an empty comment list when comments are disabled. The host retains access. Moderation queue access follows [ADR 0014](0014-moderation-auto-hide-dismiss-suspension.md).

## Past events

Ended events stay off Discover. My Events retains past events for the host and for attendees whose current attendance is `attending`, subject to moderation visibility.

### Public host profiles

[ADR 0015](0015-profiles-verification.md) permits signed-out event readers to see host identity only when the host is verified. For non-verified profiles, viewers need a qualifying readable event, friendship, ownership, or moderator access. Others receive 404. Suspended profiles are restricted to their owner and moderators.
