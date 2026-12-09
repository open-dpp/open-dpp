---
"@open-dpp/client": minor
---

Tell users when a usage limit stops them. Creating or importing a passport, starting a bulk import,
uploading media and inviting members now show a warning naming the limit that is reached, where
before they showed a general error or, when creating a passport, nothing at all. When the passport's
AI chat cannot answer, for example because the monthly AI token quota is used up or the AI provider
rejects the request, it now says it is unavailable instead of showing the server's error.
