---
"@open-dpp/main": minor
"@open-dpp/api-client": minor
---

How many passports, bytes of media and Members an Organization has is now stored with its limits, instead of being counted on every request. Passports and media change the stored usage in the transaction that writes them. Members are counted again after every Member change; if that count fails, the change stays, the failure is logged, and the next Member change or the recount endpoint below corrects the usage. The limits behave as before, with one exception: two passports created at the same moment can no longer both take the last free place. A media upload is still checked against the storage used before it, so the upload that fills the storage can go past the limit.

Media uploads and deletes now run in one transaction with the usage. An upload that is refused, or whose media cannot be saved, removes its file from the bucket again. The file stays in two cases: when the commit of the transaction fails, because the media may be stored then, and when the removal itself fails, which is logged. A delete removes the media first and its stored file after that: if the file cannot be removed, the media is gone and the unused file stays in the bucket, where before the media stayed.

A migration stores the usage of every existing Organization and removes policy documents that concurrent requests had created twice for one Organization.

New endpoint for instance admins: `POST /api/v2/policies/organizations/:organizationId/recount` recounts the usage of one Organization from its passports, media and Members, logs a warning for each value it corrects, and answers like `GET /api/v2/policies/organizations/:organizationId`. `@open-dpp/api-client` has it as `policies.recount(organizationId)`.

After a rollback to a release that does not store the usage, followed by another upgrade, the stored usage misses every write made in between. Call the recount endpoint for each Organization to correct it.

The better-auth routes `POST /api/v2/auth/organization/leave` and `POST /api/v2/auth/organization/remove-member` now answer with a 403, like the other routes the app replaces with endpoints of its own. A Member is removed through `DELETE /api/v2/organizations/members/:id`. The app itself never used either route.

AI token usage is recorded in a transaction: tokens spent by chats that run at the same time are all counted, and the monthly reset no longer overwrites tokens that are recorded at the same moment.
