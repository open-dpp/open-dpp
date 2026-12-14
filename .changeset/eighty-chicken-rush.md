---
"@open-dpp/api-client": patch
"@open-dpp/client": patch
"@open-dpp/docs": patch
"@open-dpp/dto": patch
"@open-dpp/env": patch
"@open-dpp/exception": patch
"@open-dpp/main": patch
"@open-dpp/permission": patch
"@open-dpp/testing": patch
---

Keep activity history in sync with saved changes. Rolled-back changes no longer leave history entries, and retrying a save after a write conflict no longer fails on its own duplicate entry.
