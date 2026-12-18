---
"@open-dpp/main": patch
---

Request validation moved to NestJS's built-in schema validation. A request with an invalid body, query parameter or path parameter is still answered with 400; the response body is now the NestJS standard one, `{ "statusCode": 400, "error": "Bad Request", "message": ["newEmail: Invalid email address"] }`, with one message per problem, prefixed by the field it concerns. The former body, `{ "message": "Validation failed", "errors": [...] }` with the raw Zod issues, is no longer sent. Keys named `__proto__`, `prototype` or `constructor` are now removed from a request body or query before it is validated.
