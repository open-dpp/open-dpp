---
"@open-dpp/api-client": patch
---

Keep activity history in sync with saved changes. Rolled-back changes no longer leave history entries, and retrying a save after a write conflict no longer fails on its own duplicate entry.
