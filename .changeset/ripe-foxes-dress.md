---
"@open-dpp/api-client": minor
"@open-dpp/dto": minor
"@open-dpp/main": minor
---

Add an optional EU semantic marking (`euSemantic`) to templates and passports.

- It records which EU semantic model a document originated from: core version, product group and optional product sub-group, each with its version.
- It is read from imported JSON files (export format `6.0`) and included in exports. An invalid marking rejects the import. It cannot be set or edited in the UI.
- Template copies keep it, and passports created from a template inherit it.
- `GET /templates` and `GET /passports` can filter by `coreVersion`, `productGroup`, `productGroupVersion`, `productSubGroup` and `productSubGroupVersion`, also through the API client.
- Existing templates and passports are not marked retroactively.

The marking states origin only and is not proof of compliance.
