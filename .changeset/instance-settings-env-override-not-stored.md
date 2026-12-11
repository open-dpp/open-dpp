---
"@open-dpp/main": patch
---

An instance setting that an environment variable overrides keeps its stored value. Until now, saving any other setting on the instance settings page wrote the variable's value into the database, so it stayed in force after the variable was removed. This affected `OPEN_DPP_INSTANCE_SIGNUP_ENABLED`, `OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_ENABLED` and `OPEN_DPP_PERMALINK_BASE_URL`.
