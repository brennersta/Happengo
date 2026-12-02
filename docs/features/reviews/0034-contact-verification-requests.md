# 0034 · Contact and verification requests

The public Contact page is available from Profile while signed in or out. It publishes the support address and directs verification applicants to the in-app form.

The verification queue is separate from report moderation. Requester and public profile responses omit proof URLs. Moderators can approve or reject pending requests with a reason, and the requester sees the reason for a rejection. The migration adds the request table and extends the moderation audit constraint.

Validation covers request limits, visibility, moderator decisions and the direct verification path. The app tests the contact address and Profile request states.
