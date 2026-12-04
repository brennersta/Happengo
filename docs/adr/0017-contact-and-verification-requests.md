# ADR 0017 · Contact and verification requests

**Status** Accepted

**Date** 2026-12-02

Verification requests go through Profile. Inquiries, safety reports that need human follow-up, and partnerships use the public Contact page. The address `contato@happengo.app` is an app constant. The operator configures Cloudflare Email Routing outside the repository.

Each account may have one pending request. Rejection starts a 48-hour cooldown. The API also caps new requests at three per rolling 24 hours. Proof URLs appear only in the moderator queue. Moderators cannot decide their own requests. Approval grants the verification defined in ADR 0015. Direct verification closes a pending request in the same transaction. Both approval and rejection leave an audit trail.

## Roll back the VerificationRequests migration

Before rolling back this applied migration, preserve any verification data required for audit and remove the two actions the previous CHECK constraint cannot accept. Run this SQL immediately before the rollback, with moderation writes paused.

```sql
DELETE FROM moderation_actions
WHERE action IN ('approve_verification_request', 'reject_verification_request');
```
