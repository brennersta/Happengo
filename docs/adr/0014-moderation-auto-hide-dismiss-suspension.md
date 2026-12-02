# 0014. Moderation auto-hide, dismissal and suspension

- Status: Accepted
- Date: 2026-12-02
- Decision owner: Brenner

## Decision

People can report visible events, active incidents, comments, photos and other users they encountered in an event. User reports require a readable event context and a visible host, comment author or photo uploader. Reports use the four fixed reasons. Self-reports are forbidden, including a host reporting photos on their own event. The host can delete those photos or report a visible uploader.

A user can file one report per target. The rolling cap is five reports per account across all targets in 24 hours, including resolved reports. A target enters priority review at three distinct open reporters. SAF-2 applies to events, comments and photos at that threshold. Incidents remain subject to [ADR 0012](0012-incidents.md) and user reports never automatically change the user's account.

Automatic hides store the source and an audit row with no actor. The event owner sees the event under review in My Events and on detail. The comment author sees their comment under review. The photo uploader and host see their photo under review. Hidden events stay off Discover for all viewers. A moderator can confirm a hide, dismiss reports and restore hidden content, close an incident or remove a photo. Actioned and dismissed reports never count again. Three new distinct reporters can cause a new automatic hide. Authors and hosts can still delete reported comments or photos they are authorized to remove. Deletion resolves open reports as actioned and records the deleting account and target in the audit trail.

Moderators can suspend a user with a reason and an optional expiry. Suspension prevents writes except the attendance-sharing privacy setting and deletion of the user's own or otherwise authorized content. The user can browse. Display name changes are blocked while suspended. Suspended owners' public and unlisted events are hidden from other readers. Friends-only events and incidents remain visible under existing rules. The user's comments are hidden from everyone except the author. Their photos are hidden from other readers except the host, who can still manage them. Expiry and lifting a suspension restore read-time visibility. Explicit moderation hides persist.

Reports about moderators count like other reports. Moderators cannot be suspended. Moderator access is managed through the Auth0 subject allowlist. With one moderator, blocking self-review would prevent restoring that moderator's own reported content. The audit trail records the acting moderator in those cases. The queue never exposes reporter identities.

## Consequences

Three colluding accounts can hide an event, comment or photo until a moderator reviews it. Owners and authors keep access to their own hidden items. The queue and in-app badge prioritize these cases. Lifetime uniqueness, the separate daily cap and suspension enforcement limit repeat abuse. Minimum account age may be considered later. Priority review produces no email, push or external notifications.
