---
"@open-dpp/main": patch
---

Expired sessions, expired organization invitations and revoked guest accesses are now deleted from the database by TTL indexes. Accepted, rejected and canceled organization invitations are deleted at the latest when they would have expired. A one-time migration also adds indexes on the session token and user, so looking up a session no longer scans the whole collection.
