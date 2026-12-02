# ADR 0018 · Estonian and moderator user directory

**Status** Accepted

**Date** 2026-12-02

Estonian joins English and Brazilian Portuguese. Language preferences stay on the client. Photon does not support an Estonian language parameter, so requests omit it. The unused `ck_users_language` constraint stays as it is. A future server-side preference sync would need to add `et`.

The user directory requires a signed-in moderator. Signed-in callers without moderator access receive 404. Search uses display names only, and the response excludes identity-provider fields. Hosted totals include every event owned by the user, including past, cancelled and hidden events.
