# 0032 · Profiles and verification

People can upload a profile photo and open a host profile from Discover or an event. Profile reporting keeps the source event as report context. Moderators manage photos, profile information and verification from the queue or the public profile page.

Verification is manual and audited. Only verified people publish profile extras. Public profile reads apply event visibility, friendship and suspension rules. Profile payloads omit account metadata and upcoming events use the existing bounded map-event shape. Avatars use the existing managed identity and private media container, with server-side JPEG re-encoding.

`ProfilesVerification` adds nullable user fields, a verifier reference and audit constraints. The API deploy applies it before the web client is deployed.
