---
"@open-dpp/env": patch
---

A misconfigured environment still stops the backend at startup, but the error reads differently: it begins with `Config validation error:` (was `Environment is not properly configured:`) and lists one `VARIABLE: problem` line per problem. Log alerts that match the old text need updating. An incomplete cloud auth configuration now names each missing `OPEN_DPP_AUTH_CLOUD_*` variable, and an admin user with only one of `OPEN_DPP_AUTH_ADMIN_USERNAME` and `OPEN_DPP_AUTH_ADMIN_PASSWORD` names the missing one. Variables in a `.env` file in the backend's working directory that open-dpp does not know now reach the process environment instead of being dropped, so a setting for Node.js or a library that is placed there takes effect.
