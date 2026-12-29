---
"@open-dpp/main": minor
"@open-dpp/client": minor
"@open-dpp/api-client": minor
---

The passport limit of an organization now applies per calendar year instead of to all passports it ever had. It counts the passports created in the current year that still exist, drafts included, and starts over on 1 January. Deleting a draft frees its place only in the year it was created. A limit of `0` still means unlimited.

A migration keeps the limit of every organization and starts its count with the passports created so far this year, so no organization has less room than before. `OPEN_DPP_DEFAULT_MODEL_CREATE_CAP` keeps its name and is now the default number of passports per organization and calendar year. The year turns at midnight in the time zone of the server, which is UTC in the published image and can be changed with `TZ`.

`GET /policies/organizations/:organizationId` now returns `reset` for `PASSPORT_CREATE_LIMIT`, and a 429 `limit_exceeded` answer carries `reset` for the passport limit and the AI tokens. Both also carry the new `resetDate`, the date of `reset` on the calendar of the server. The usage page and the messages about a reached limit show that date.
