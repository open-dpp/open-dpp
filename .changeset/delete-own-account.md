---
"@open-dpp/main": minor
"@open-dpp/client": minor
"@open-dpp/dto": minor
"@open-dpp/api-client": minor
"@open-dpp/docs": minor
---

Users can delete their own account in the new "Danger zone" of the profile and the guest profile, after confirming with their password. The deletion is immediate and irreversible: it removes the user, their sessions, memberships, API keys, Trusted Client tokens, pending email change, password-reset links, the invitations they sent or received and the guest access granted to them, and it clears the IP address of their traceability events. Organizations, passports, templates and media stay, also when the user was their only owner. `DELETE /api/v2/users/me` (body `{ password }`) accepts only a browser session and allows three tries per hour. better-auth's `/admin/remove-user` is now blocked, because it left memberships and working API keys behind.
