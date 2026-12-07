---
"@open-dpp/main": minor
"@open-dpp/client": minor
---

An instance can require a verified email address before a user creates an organization. Sign-up sends the verification email but does not wait for it, so until now an account with an unconfirmed or made-up address could set up organizations straight away.

The new instance setting "Verified email required to create organizations" is off by default, so existing instances behave as before. An admin turns it on on the instance settings page, or the operator sets `OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_REQUIRES_VERIFIED_EMAIL` to `"true"` or `"false"`, which locks the setting on that page.

While it is on:

- `POST /organizations` answers `403 Forbidden` with the message "You must verify your email address before you can create an organization." to a user whose email address is not verified, whether the request carries a session cookie, an api key or an access token.
- The create-organization page shows that user how to verify their address, with a button that sends the verification email again, instead of the form. The link in that email leads back to the page.
- A user who verifies their address can create an organization right away, without signing in again.
- Admins are exempt, as they are from the "Public creation of organizations enabled" setting. Users invited to an existing organization are not affected.

`GET /instance-settings/public` returns the setting as `organizationCreationRequiresVerifiedEmail` to signed-in users.
