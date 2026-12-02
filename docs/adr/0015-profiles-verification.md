# ADR 0015 · Profile photos and verification

**Status** Accepted

**Date** 2026-12-02

Moderators grant verification manually as business, organization or person with a short descriptive label. Moderators cannot verify their own account or verify a suspended account. Grants, updates and removals are audited. Only verified users can edit or publish a bio, curated category, website, up to three HTTPS links and a public address. Unverifying hides this information and preserves it for a later grant.

Verified profiles are public. Other profiles are available to the owner, moderators, friends and signed-in people who can read a recent hosted event. An ended event can qualify for at most seven days, subject to event visibility rules. All other readers receive 404. Suspension restricts profile access to the owner and moderators without deleting verification. A profile lists up to twenty readable, ongoing or upcoming events and excludes cancelled and hidden events.

Profile photos follow display-name visibility and have an additional suspension restriction for viewers other than the owner and moderators. Map payloads omit avatars. The API decodes accepted photos and center-crops two fresh JPEGs to strip embedded metadata. It reuses the event-photo image job limit and short-lived read URLs.

Avatars are stored under `avatars/` in the existing private `event-photos` container. This reuses the existing roles and container, while separating the two kinds of media by key prefix. A future container split would require copying objects. Moderators can remove a photo or clear profile info and can choose whether removing the photo resolves open user reports.

Users may request verification from Profile. Moderator decisions and proof URL access follow [ADR 0017](0017-contact-and-verification-requests.md).
