# better-auth: a throwaway User, an Organization and a signed-in session from the backend

Research for [Creating a User, an Organization and a signed-in session from the backend in better-auth](https://github.com/open-dpp/open-dpp/issues/1414), part of the map [Wayfinder: Challenge Mode, a research instrument for moderated usability interviews](https://github.com/open-dpp/open-dpp/issues/1413). Researched 2026-12-11. Throwaway branch `research/better-auth-throwaway-user-session`, never merged.

**What it rests on.**

- open-dpp `main` at commit `f3d1d90e4` runs better-auth **1.6.17**: [`apps/main/package.json` L44](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/package.json#L44) asks for `^1.6.17`, and [`pnpm-lock.yaml` L322-L324](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/pnpm-lock.yaml#L322-L324) and [L4366](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/pnpm-lock.yaml#L4366) resolve it to 1.6.17.
- Every better-auth claim links the source or the docs at the tag [`v1.6.17`](https://github.com/better-auth/better-auth/tree/v1.6.17). The docs cited are the `.mdx` files at that tag, so they belong to this version.
- Every open-dpp claim links the file and line at commit `f3d1d90e4`.
- Claims marked **(probe)** were also run, in a Node script against the installed better-auth 1.6.17 with its memory adapter. The appendix describes it. The probe did not run inside open-dpp's NestJS and MongoDB wiring; section 7 says what that leaves open.

## Answer in brief

**First Passport: the backend creates everything.** Three server-only calls, in this order:

1. **User**: `auth.api.createUser` of the `admin` plugin, called without headers and without a password. It writes one `user` row and nothing else: no Account, no session, no verification row, no mail. open-dpp's user hooks run.
2. **Organization**: `OrganizationsService.createOrganization`. It is the only code that emits `organization.created`, so it is the only way that brings the official Templates and the default Limits and Quotas. It writes the `organization` row and the Owner's `member` row.
3. **Session**: one server-only endpoint in a small better-auth plugin of open-dpp's own, which calls `internalAdapter.createSession` and `setSessionCookie`. The start flow's Nest controller calls it with `returnHeaders: true` and writes the `Set-Cookie` values to its own response, the way `DELETE /users/me` does today. It writes one `session` row.

The order matters. open-dpp's session hook copies the User's earliest membership into the session's `activeOrganizationId` when the session is created. A session created before the Organization starts without an active Organization.

This way no password exists at any point, and the session can be capped at a fixed length that better-auth does not renew.

**What does not fit.**

- Impersonation needs an admin's session in the calling request, and its response carries a cookie that restores that admin session.
- The one-time token only moves a session that already exists to another request.
- The anonymous plugin opens a public endpoint that creates Users without any access code, and it deletes Users in the way open-dpp deliberately blocks.

**Telling the User apart later**: by the Challenge Session, which Challenge Mode stores with the User's id. An email address at a reserved domain (`…@….invalid`) helps the eye in the admin's user list, but anyone can sign up with such an address, so it proves nothing.

**Onboarding: the sign-up happens later.** better-auth passes the sign-up request to `databaseHooks.user.create.after` and to `hooks.after`, and both can read a cookie the start flow set earlier. Recommendation: the start flow sets its own HttpOnly cookie with an unguessable Challenge Session token; a `user.create.after` hook that acts only on the path `/sign-up/email` reads it and writes the new User's id to the Challenge Session. Nothing is added to the User, and the client does not take part.

Sections 5 and 6 give the reasons and the cost.

## 1. What open-dpp's wiring does to every User, session and Organization

open-dpp configures better-auth in one place, [`auth.provider.ts` L153-L368](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L153-L368). Plugins: `apiKey`, `organization`, `admin({})` and, while the OAuth Provider is on, `jwt` and `oauthProvider` ([L317-L364](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L317-L364)). `hooks` is empty ([L316](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L316)). There is no `advanced` block, so cookie names and attributes are better-auth's defaults.

### Hooks on a User

better-auth runs `databaseHooks.user.create.before` and `.after` inside `internalAdapter.createUser` ([`internal-adapter.ts` L153-L171](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/db/internal-adapter.ts#L153-L171), [`with-hooks.ts` L29-L100](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/db/with-hooks.ts#L29-L100)). The hook's second argument is the endpoint context of the call that created the User, or `null` outside an endpoint ([`with-hooks.ts` L38](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/db/with-hooks.ts#L38), [`init-options.ts` L1251-L1280](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/core/src/types/init-options.ts#L1251-L1280)). **(probe)**

open-dpp's `user.create.before` hook ([`auth.provider.ts` L305-L309](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L305-L309)) does two things:

- `applyLegalConsent` demands `termsAccepted` only when the context's path is `/sign-up/email`. A User created any other way passes through untouched ([`user-legal-consent-hook.ts` L20-L43](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/users/infrastructure/user-legal-consent-hook.ts#L20-L43)).
- `fillMissingDisplayName` gives every User a non-blank `name` ([`user-display-name-hook.ts` L18-L33](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/users/infrastructure/user-display-name-hook.ts#L18-L33)).

The `admin` plugin adds its own `user.create.before` hook that sets the role `user` when none is given ([`admin.ts` L77-L89](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/admin.ts#L77-L89)).

`firstName` and `lastName` are declared `required` ([`auth.provider.ts` L180-L191](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L180-L191)). better-auth checks `required` only when it parses a sign-up body ([`schema.ts` L143-L214](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/db/schema.ts#L143-L214)); `internalAdapter.createUser` and the adapter do not ([`factory.ts` L195-L224](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/core/src/db/adapter/factory.ts#L195-L224)). A User created from the backend without them is stored. **(probe)**

### Hooks on a session

Every session goes through `internalAdapter.createSession`, which runs `databaseHooks.session.create` ([`internal-adapter.ts` L322-L443](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/db/internal-adapter.ts#L322-L443)). open-dpp hooks in twice ([`auth.provider.ts` L278-L304](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L278-L304)):

- `before`: sets `activeOrganizationId` to the User's earliest membership ([`active-organization-gate.ts` L17-L37](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/infrastructure/active-organization-gate.ts#L17-L37)).
- `after`: `recordLastLogin` writes `lastLoginAt` on the User, except for an impersonated session ([`user-last-login-hook.ts` L13-L38](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/users/infrastructure/user-last-login-hook.ts#L13-L38)).

The `admin` plugin refuses a session for a banned User in its own `session.create.before` hook, but only when an endpoint context exists ([`admin.ts` L90-L123](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/admin.ts#L90-L123)).

### Email verification is not required to sign in

`emailAndPassword` sets no `requireEmailVerification` ([`auth.provider.ts` L219-L234](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L219-L234)); its default is `false` ([`email-password.mdx` L511-L522](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/authentication/email-password.mdx#L511-L522)). better-auth refuses an unverified sign-in only when that option is on ([`sign-in.ts` L534-L566](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/api/routes/sign-in.ts#L534-L566)). `AuthGuard` never reads `emailVerified` ([`auth.guard.ts` L74-L111](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/infrastructure/guards/auth.guard.ts#L74-L111)). On the backend, `emailVerified` decides one thing: whether a guest access matches the User ([`direct-guest-access.ts` L123](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/guest-access/domain/direct-guest-access.ts#L123)).

`sendOnSignUp: true` sends the verification mail at sign-up ([`auth.provider.ts` L235-L276](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L235-L276)). The option acts in the sign-up endpoint ([`sign-up.ts` L374-L401](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/api/routes/sign-up.ts#L374-L401)); the `admin` plugin's `createUser` sends nothing ([`routes.ts` L335-L467](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/routes.ts#L335-L467)). **(probe)**

### The Organization and `organization.created`

- `organization.created` is a NestJS event of open-dpp. better-auth does not know it. One line emits it: [`organizations.service.ts` L73-L78](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/application/services/organizations.service.ts#L73-L78), inside `OrganizationsService.createOrganization`. Its one caller on `main` is `POST /organizations` ([`organizations.controller.ts` L56-L72](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/presentation/organizations.controller.ts#L56-L72)).
- The same method checks the instance setting `organizationCreationEnabled` against the `userRole` it is given ([L50-L53](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/application/services/organizations.service.ts#L50-L53)) and seeds the default Limits and Quotas ([L63-L71](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/application/services/organizations.service.ts#L63-L71)).
- Of the `Session` it is given, it reads only `session.userId` ([L55-L59](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/application/services/organizations.service.ts#L55-L59)). `AuthGuard` already builds such a `Session` from a bare user id for api keys ([`auth.guard.ts` L172-L176](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/infrastructure/guards/auth.guard.ts#L172-L176)).
- Below it, `OrganizationsRepository.create` calls better-auth's `createOrganization` with `userId` in the body and no headers ([`organizations.repository.ts` L20-L40](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/infrastructure/adapters/organizations.repository.ts#L20-L40)). better-auth accepts that as a server call: without a session it throws only if the call carries a request or headers, and then takes the User from `userId` ([`crud-org.ts` L100-L116](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/organization/routes/crud-org.ts#L100-L116), [`organization.mdx` L93-L112](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/plugins/organization.mdx#L93-L112)). It writes the `organization` row and a `member` row with the role `owner` ([`crud-org.ts` L189-L212](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/organization/routes/crud-org.ts#L189-L212)). **(probe)**
- open-dpp's `beforeCreateOrganization` hook makes the slug the id and rejects any slug that is not a 24-character hex id ([`organization-slug-hook.ts` L14-L29](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/infrastructure/organization-slug-hook.ts#L14-L29)). It runs for every call of better-auth's endpoint ([`crud-org.ts` L164-L176](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/organization/routes/crud-org.ts#L164-L176)).
- The HTTP route `/organization/create` is blocked ([`blocked-better-auth-paths.ts` L1-L17](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/presentation/blocked-better-auth-paths.ts#L1-L17)).

So a backend flow that calls `OrganizationsService.createOrganization` gets the setting check, the slug hook, the default Limits and Quotas, and the event. A flow that calls `auth.api.createOrganization` or `OrganizationsRepository.create` directly gets the slug hook only: no event, no Templates.

Two facts about the Templates import that the start flow has to know:

- It runs in the background. The service calls `emit`, not `emitAsync` ([`organizations.service.ts` L75](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/application/services/organizations.service.ts#L75)), and the listener is `async` ([`organization-created.listener.ts` L15-L25](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/templates/application/listeners/organization-created.listener.ts#L15-L25)). Only `emitAsync` returns the listeners' results as a promise ([EventEmitter2 README](https://github.com/EventEmitter2/EventEmitter2#emitteremitasyncevent--eventns-arg1-arg2-)). `createOrganization` therefore returns before the Templates exist.
- It fetches the Templates from GitHub at that moment ([`official-template.repository.ts` L22-L46](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/templates/infrastructure/official-template.repository.ts#L22-L46)), and a failure is only logged ([`official-templates-import.service.ts` L31-L47](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/templates/application/services/official-templates-import.service.ts#L31-L47)).

## 2. The ways to create the User

| Way | Needs | Rows | open-dpp's user hooks |
|---|---|---|---|
| `auth.api.createUser` (`admin` plugin), no password | A server call with neither `headers` nor `request`. With headers it needs a session that may create users. | `user` | Run. `applyLegalConsent` passes it through. |
| The same with a random password | The same | `user`, `account` (credential, password hash) | The same |
| `internalAdapter.createUser` through `await auth.$context` | Server code only | `user` | Run, with a `null` context |
| `auth.api.signUpEmail` from the server | A password. `termsAccepted: true` while the instance links terms or a privacy policy. | `user`, `account`, `session`; a verification **mail** to the address | Run. `applyLegalConsent` enforces consent. |
| Anonymous plugin, `POST /sign-in/anonymous` | Nothing: a public endpoint. The plugin is not installed. | `user` (`isAnonymous: true`), `session` | Run |
| Magic link plugin | A mail callback; two public endpoints. Not installed. | `verification` until used, then `user` (`emailVerified: true`), `session` | Run |

Details:

- **`admin` plugin's `createUser`.**
  - It checks for a session, and throws `UNAUTHORIZED` only when there is none *and* the call carries a request or headers ([`routes.ts` L336-L338](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/routes.ts#L336-L338)). A plain `auth.api.createUser({ body })` passes. The same call with an empty `Headers` object is refused. **(probe)** A Nest controller must therefore not forward the Participant's request headers to it.
  - `password` is optional in 1.6.17, and without it no credential Account is created ([`routes.ts` L247-L250](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/routes.ts#L247-L250), [L451-L462](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/routes.ts#L451-L462)). **(probe)** The docs at the same tag still list `password` without the question mark ([`admin.mdx` L73-L102](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/plugins/admin.mdx#L73-L102)); the source is what runs.
  - `data` is spread into the new User ([`routes.ts` L435-L443](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/routes.ts#L435-L443)). The adapter keeps only keys that are fields of the user schema ([`factory.ts` L195-L224](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/core/src/db/adapter/factory.ts#L195-L224)). So `data: { firstName, lastName, emailVerified: true }` is stored, a field declared with `input: false` can be set this way, and an undeclared key is dropped. **(probe)**
  - The email address must be syntactically valid and unused ([`routes.ts` L421-L434](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/routes.ts#L421-L434)); open-dpp's user collection also has a unique index on it ([`user.schema.ts` L16-L17](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/users/infrastructure/schemas/user.schema.ts#L16-L17)). An address such as `participant-<random>@challenge.invalid` is accepted. **(probe)**
  - open-dpp already calls it this way, with a password: the seeded admin ([`auth.provider.ts` L76-L88](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L76-L88)) and `UsersRepository.save` ([`users.repository.ts` L24-L48](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/users/infrastructure/adapters/users.repository.ts#L24-L48)). `UsersService.createUser`, which wraps the latter, also sends a password reset mail and a verification mail ([`users.service.ts` L34-L62](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/users/application/services/users.service.ts#L34-L62)), so it is not the call for a throwaway User.
- **`internalAdapter.createUser`.** `auth.$context` resolves to the auth context ([`types/auth.ts` L13](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/types/auth.ts#L13)); open-dpp already uses it in [`accounts.service.ts` L24](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/accounts/application/services/accounts.service.ts#L24). The docs name the internal adapter as the way to write with `databaseHooks` applied ([`hooks.mdx` L269-L273](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/concepts/hooks.mdx#L269-L273)). It does none of what the endpoint does around it: no email check, no role handling.
- **`signUpEmail` from the server.** The hook sees the path `/sign-up/email` also for a server call **(probe)**, so the consent rule applies ([`better-auth-helper.ts` L94-L102](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/test/better-auth-helper.ts#L94-L102) passes `termsAccepted` for that reason). It sends the verification mail to an address nobody reads. **(probe)** The instance setting `signupEnabled` is checked in the controller only ([`auth.controller.ts` L24-L29](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/presentation/auth.controller.ts#L24-L29)), so a server call ignores it.
- **Anonymous plugin.** `POST /sign-in/anonymous` takes no credential, creates a User named "Anonymous" with a generated address, and signs it in ([`anonymous/index.ts` L64-L143](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/anonymous/index.ts#L64-L143)). **(probe)** An access code check would have to be put in front of it in `AuthController`.
- **Magic link plugin.** `POST /sign-in/magic-link` stores a verification row and calls `sendMagicLink` with the link ([`magic-link/index.ts` L236-L243](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/magic-link/index.ts#L236-L243)); `GET /magic-link/verify` creates the User if missing, marks the email verified, creates the session and sets the cookie ([L386-L424](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/magic-link/index.ts#L386-L424)). The backend could catch the link instead of mailing it. It is a detour to what the next section does directly. Not run in the probe.

## 3. The ways to hand the browser a signed-in session

A session reaches the browser as a cookie. Its name is `better-auth.session_token`, with the prefix `__Secure-` when `baseURL` starts with `https://` ([`cookies/index.ts` L61-L71](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/cookies/index.ts#L61-L71), [L87-L111](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/cookies/index.ts#L87-L111)). It is `HttpOnly`, `SameSite=Lax`, `Path=/` ([L100-L109](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/cookies/index.ts#L100-L109)). Its value is the session token, a dot, and an HMAC-SHA256 of the token keyed with the auth secret ([`cookie-builder.ts` L8-L11](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/test-utils/cookie-builder.ts#L8-L11), [`crypto/index.ts` L112-L124](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/crypto/index.ts#L112-L124)). `AuthGuard` resolves it through `auth.api.getSession` ([`auth.guard.ts` L197-L214](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/infrastructure/guards/auth.guard.ts#L197-L214)).

A Nest controller can pass on cookies that a better-auth call produced: `returnHeaders: true` returns the response headers of an `auth.api` call ([`api.mdx` L58-L86](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/concepts/api.mdx#L58-L86)). `DELETE /users/me` does this on `main` with the cookies of `signOut` ([`sessions.service.ts` L59-L70](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/application/services/sessions.service.ts#L59-L70), [`users.controller.ts` L100-L116](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/users/presentation/users.controller.ts#L100-L116)).

| Way | Needs | Rows | Session it gives |
|---|---|---|---|
| **A. Server-only endpoint** in an own plugin: `internalAdapter.createSession` + `setSessionCookie` | `auth.api` only; the endpoint has no HTTP route | `session` | Any length. Not renewed if the cookie is set with `dontRememberMe`. |
| **B. Internal adapter from Nest** + a cookie signed by hand | Server code only | `session` | The same, but open-dpp builds the cookie itself |
| **C. Random password + `auth.api.signInEmail`** | A credential Account | `account`, `session` | 7 days, renewed; or 1 day fixed with `rememberMe: false` |
| **D. `admin` impersonation** | An admin's session in the calling request | `session` with `impersonatedBy` | 1 hour by default; sets an `admin_session` cookie |
| **E. One-time token plugin** | A session that already exists | `verification` until redeemed, at most 3 minutes | The existing session, moved to another request |
| **F. Test utils plugin** | Server code only | `session` | As B. Documented as test-only. |

### A. A server-only endpoint that creates the session and sets the cookie

- `createAuthEndpoint.serverOnly(options, handler)` declares an endpoint that `auth.api.*` can call and that is never put on the HTTP router ([`core/src/api/index.ts` L148-L178](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/core/src/api/index.ts#L148-L178)). First-party plugins use it, for example the organization plugin's `addMember` ([`crud-members.ts` L51](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/organization/routes/crud-members.ts#L51)), and a test pins that such endpoints answer 404 over HTTP ([`server-only-endpoints.test.ts` L12-L17](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/api/server-only-endpoints.test.ts#L12-L17)). **(probe: 404, and no `path` on the `auth.api` function)** The plugin-authoring docs at this tag do not describe it; it is documented in the source only.
- Inside the handler, `ctx.context.internalAdapter.createSession(userId, dontRememberMe, override, overrideAll)` writes the session ([`internal-adapter.ts` L322-L327](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/db/internal-adapter.ts#L322-L327)), and `setSessionCookie(ctx, { session, user }, dontRememberMe)` sets the signed cookie ([`cookies/index.ts` L286-L328](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/cookies/index.ts#L286-L328)). These are the two calls every sign-in in better-auth ends with ([`sign-in.ts` L568-L588](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/api/routes/sign-in.ts#L568-L588)).
- Called with `returnHeaders: true`, it returns the `Set-Cookie` values, and `getSession` resolves them to the User. **(probe)**
- It creates no Account. A User without a credential Account cannot sign in with a password ([`sign-in.ts` L502-L512](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/api/routes/sign-in.ts#L502-L512)).
- The session row has an empty `ipAddress` and `userAgent`, because the call carries no request ([`internal-adapter.ts` L328-L352](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/db/internal-adapter.ts#L328-L352)). **(probe)**

**Session length.** This is the one place where the details decide the outcome:

- `dontRememberMe = true` gives a session of one day ([`internal-adapter.ts` L354-L361](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/db/internal-adapter.ts#L354-L361)). Any other length needs `override.expiresAt` together with `overrideAll = true`, because the default is written after the override ([L349-L369](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/db/internal-adapter.ts#L349-L369)). Impersonation sets its one hour this way ([`routes.ts` L1270-L1280](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/routes.ts#L1270-L1280)).
- `getSession` renews a session to a full `expiresIn` (7 days) once it is older than `updateAge`, measured back from its expiry ([`session.ts` L402-L456](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/api/routes/session.ts#L402-L456), [`session-management.mdx` L21](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/concepts/session-management.mdx#L21)). A session created with two hours to live counts as overdue at once: the first `getSession` moved it to 168 hours. **(probe)**
- It skips the renewal when the request carries the `dont_remember` cookie ([`session.ts` L386-L401](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/api/routes/session.ts#L386-L401)). `setSessionCookie(…, true)` sets that cookie and makes the session cookie end with the browser session ([`cookies/index.ts` L303-L325](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/cookies/index.ts#L303-L325)). With it, the two-hour session stayed at two hours. **(probe)**

So a capped throwaway session needs both: the expiry at creation and `dontRememberMe` on the cookie.

### B. The internal adapter called from Nest

`(await auth.$context).internalAdapter.createSession(userId)` works outside any endpoint; the hooks then get a `null` context. **(probe)** Outside an endpoint there is no `ctx` for `setSessionCookie`, so open-dpp would sign and serialize the cookie itself. better-auth's own test utils show how: name and attributes from `ctx.authCookies.sessionToken`, value from `makeSignature` ([`auth-helpers.ts` L5-L30](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/test-utils/auth-helpers.ts#L5-L30), [`cookie-builder.ts` L8-L43](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/test-utils/cookie-builder.ts#L8-L43)). A cookie built that way was accepted. **(probe)** It copies an internal format into open-dpp (the signature, the URL encoding, the `dont_remember` cookie), where way A calls the function that owns it.

### C. A random password, then `signInEmail`

`createUser` with a random password and `auth.api.signInEmail({ body, returnHeaders: true })` gives the cookie with no new better-auth code. **(probe)** open-dpp's test helper signs its test Users in exactly so ([`better-auth-helper.ts` L45-L51](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/test/better-auth-helper.ts#L45-L51)). It leaves a credential Account with a password hash. The session is the normal one: 7 days and renewed, or one day fixed with `rememberMe: false` ([`sign-in.ts` L568-L588](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/api/routes/sign-in.ts#L568-L588)); no other length.

### D. Impersonation

- `impersonateUser` runs behind `adminMiddleware`, which throws `UNAUTHORIZED` without a session, for a server call too ([`routes.ts` L33-L46](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/routes.ts#L33-L46), [L1179-L1186](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/routes.ts#L1179-L1186)). **(probe)** The docs say the same of all admin operations ([`admin.mdx` L71](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/plugins/admin.mdx#L71)).
- It creates a session with `impersonatedBy` and one hour to live ([L1270-L1280](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/routes.ts#L1270-L1280)).
- It also sets a signed `admin_session` cookie that holds the admin's session token ([L1287-L1299](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/routes.ts#L1287-L1299)). `stopImpersonating` reads that cookie and restores the admin's session ([L1330-L1389](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/routes.ts#L1330-L1389)). **(probe: the response sets `admin_session` with seven days to live)**

It is built for an admin who steps into a User's place in the admin's own browser. A Participant's request carries no admin session. Minting one on the server and passing the response cookies on would hand the Participant the means to become that admin.

### E. One-time token

`generateOneTimeToken` needs a session ([`one-time-token/index.ts` L137-L154](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/one-time-token/index.ts#L137-L154)), stores the session token in a `verification` row for three minutes ([L98-L116](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/one-time-token/index.ts#L98-L116)), and `verifyOneTimeToken` deletes the row and sets that session's cookie ([L170-L211](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/one-time-token/index.ts#L170-L211)). **(probe)** The docs describe it as a way to carry a session across domains ([`one-time-token.mdx` L6](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/plugins/one-time-token.mdx#L6)). It creates neither a User nor a session. It would only matter if the request that creates the session came from somewhere other than the Participant's browser, for example an admin preparing a link. The redeeming request has no `dont_remember` cookie, so the cookie it gets is a 7-day one **(probe)**, and by the renewal rule under A the session would be renewed from then on.

### F. Test utils plugin

`testUtils()` adds `ctx.test.login({ userId })`, which is way B ready-made ([`auth-helpers.ts` L5-L30](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/test-utils/auth-helpers.ts#L5-L30)). Its docs say it is "designed for test environments only" and recommend keeping it out of a production auth config ([`test-utils.mdx` L8-L10](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/plugins/test-utils.mdx#L8-L10), [L43-L49](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/plugins/test-utils.mdx#L43-L49)). Challenge Mode ships in the production config, so this is not a way; it is evidence that way B's technique is better-auth's own.

### What happens to a session that is already in the browser

A new session cookie replaces the old one in the browser. The earlier session row stays valid until it expires: no sign-in revokes other sessions. **(probe)** A developer of open-dpp who takes a Challenge while signed in keeps a live session row for their own User.

## 4. Telling a throwaway User apart later

| Marker | Set by | Holds as proof? |
|---|---|---|
| The Challenge Session row with the User's id | Challenge Mode's own collection | Yes. Only the backend writes it. |
| A user field declared with `input: false` | `data` of `createUser`, or a hook | Yes. A sign-up body that sets it is rejected. |
| Email address at a reserved domain | The address the backend makes up | No. Anyone can sign up with such an address. |
| No Account row | Way A or B | No. It is a side effect, and a password reset adds an Account. |
| `session.impersonatedBy` | Impersonation only | For that session only |
| `user.isAnonymous` | Anonymous plugin only | Yes, if the plugin were used |

- **Challenge Session row.** It keeps the fact in the module that owns it, which is the repository's rule for data ownership ([`CLAUDE.md` L89, "Data ownership"](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/CLAUDE.md?plain=1#L89)). `UserDeletionService` asks every new place that stores something about a User for a deletion step ([`user-deletion.service.ts` L42-L49](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/users/application/services/user-deletion.service.ts#L42-L49)), and the map already lists that step.
- **A user field.** A field in `user.additionalFields` with `input: false` cannot be set from a sign-up body: better-auth answers 400 `FIELD_NOT_ALLOWED` ([`schema.ts` L153-L169](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/db/schema.ts#L153-L169)). **(probe)** `createUser`'s `data` can set it. **(probe)** `lastLoginAt` and `termsAcceptedAt` are declared this way today ([`auth.provider.ts` L204-L213](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L204-L213)). It puts a Challenge Mode fact on every User document and into the users module.
- **Reserved domain.** `.invalid` is a reserved top-level domain ([RFC 2606, section 2](https://www.rfc-editor.org/rfc/rfc2606#section-2)), and a lookup of any name under it returns "no such domain" ([RFC 6761, section 6.4](https://www.rfc-editor.org/rfc/rfc6761#section-6.4)). Mail to it has nowhere to go. Throwaway Users show up in the instance admin's user list, which reads all Users ([`UsersAdminView.vue` L27](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/client/src/view/admin/UsersAdminView.vue#L27)); the address makes them recognisable there. But the sign-up endpoint accepts any valid address ([`sign-up.ts` L208-L212](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/api/routes/sign-up.ts#L208-L212)), so cleanup must never select Users by address.

The Organization can carry a marker too: `OrganizationsService.createOrganization` passes `metadata` through to better-auth ([`organization.ts` L6-L10](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/domain/organization.ts#L6-L10), [`organizations.repository.ts` L27-L35](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/infrastructure/adapters/organizations.repository.ts#L27-L35)). The Organization DTO returns `metadata` to its members ([`organization-dto.mapper.ts` L13](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/presentation/organization-dto.mapper.ts#L13)).

## 5. Recommendation for the signed-in start (First Passport)

**User: `auth.api.createUser` without a password. Organization: `OrganizationsService.createOrganization`. Session: way A, a server-only endpoint. Marker: the Challenge Session row.**

The endpoint as it ran in the probe, without the validation of its input:

```ts
// createAuthEndpoint from "better-auth/api", setSessionCookie from "better-auth/cookies"
createThrowawaySession: createAuthEndpoint.serverOnly({ method: "POST" }, async (ctx) => {
  const user = await ctx.context.internalAdapter.findUserById(ctx.body.userId);
  const session = await ctx.context.internalAdapter.createSession(
    user.id,
    true, // dontRememberMe
    { expiresAt: new Date(ctx.body.expiresAt) },
    true, // overrideAll: without it, expiresAt is replaced by the default
  );
  await setSessionCookie(ctx, { session, user }, true); // also sets dont_remember: no renewal
  return ctx.json({ token: session.token, expiresAt: session.expiresAt });
}),
```

The caller: `auth.api.createThrowawaySession({ body: { userId, expiresAt }, returnHeaders: true })`, then `headers.getSetCookie()` onto the Nest response.

Reasons:

- **No password exists.** Way C needs one, generated and thrown away, and leaves its hash in an Account. The map asks for "no fixed password, no secret in code"; with way A there is no password of any kind.
- **Nothing is mailed** and no verification row is written, unlike a server-side sign-up.
- **All of open-dpp's hooks run**, and the event fires, because the User goes through `internalAdapter.createUser`, the session through `internalAdapter.createSession`, and the Organization through `OrganizationsService`.
- **The session can end with the Challenge.** Only ways A and B can set a length of their own and keep better-auth from renewing it.
- **The cookie is written by `setSessionCookie`**, the function that owns its format. Way B rebuilds that format in open-dpp.
- **The endpoint cannot be reached over HTTP**, whatever the instance setting says. Access code, consent and the `challengeModeEnabled` switch stay in the Nest controller that calls it.

What it costs:

- **A plugin in the auth config**: one endpoint of about fifteen lines in `auth.provider.ts`'s plugin list. `createAuthEndpoint.serverOnly` is in the source and used by first-party plugins, but not in the plugin docs at this tag, so an upgrade of better-auth has to re-check it.
- **A decision on `organizationCreationEnabled`.** `OrganizationsService.createOrganization` refuses a non-admin while the setting is off ([`organizations.service.ts` L50-L53](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/application/services/organizations.service.ts#L50-L53)). The start flow either respects that, or the service gets a way in for system actions. Passing `UserRole.ADMIN` for a User who is none would be a lie in the call.
- **The Templates arrive later and from the network** (section 1). If First Passport needs them on the Participant's first screen, the start flow has to wait for the import itself, for example by calling `OfficialTemplatesImportService` directly, or bring its own sample data.
- **`emailVerified` has to be chosen.** `data: { emailVerified: true }` is accepted, as for the seeded admin ([`auth.provider.ts` L79-L83](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L79-L83)). With `false`, the profile page shows an "email not verified" badge with a button to resend the mail, and the admin's list marks the User and offers the same ([`EmailChangeCard.vue` L222-L250](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/client/src/components/profile/EmailChangeCard.vue#L222-L250), [`AdminUsersList.vue` L83-L112](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/client/src/components/admin/AdminUsersList.vue#L83-L112)). With `true`, the User claims a verified address that has no mailbox.
- **What a User without an Account cannot do.** The two flows that ask for the current password fail for them: changing the email address and deleting the own account ([`accounts.service.ts` L18-L40](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/accounts/application/services/accounts.service.ts#L18-L40), [`email-change-requests.service.ts` L54](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/email-change-requests/application/services/email-change-requests.service.ts#L54), [`user-deletion.service.ts` L36-L40](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/users/application/services/user-deletion.service.ts#L36-L40)). A Challenge with such a Task would need way C.
- **Cleanup needs a new way into `UserDeletionService`.** Its only public method confirms with the User's password, and `delete` is private on purpose ([`user-deletion.service.ts` L36-L50](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/users/application/services/user-deletion.service.ts#L36-L50)). This is true for way C as well, since nobody keeps the password. better-auth's own `deleteUser` removes sessions, Accounts and the User only ([`internal-adapter.ts` L287-L321](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/db/internal-adapter.ts#L287-L321)), which is why open-dpp blocks `/admin/remove-user` ([`blocked-better-auth-paths.ts` L9-L10](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/presentation/blocked-better-auth-paths.ts#L9-L10)).
- **One way back in remains: the password reset.** For a User without an Account, `resetPassword` creates one ([`password.ts` L291-L313](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/api/routes/password.ts#L291-L313)). The token travels by mail to the User's address ([`auth.provider.ts` L221-L233](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L221-L233)). An `.invalid` address receives nothing on a real mail relay; a development mail catcher shows the mail.

**If no plugin is wanted**, way C is the fallback: `createUser` with a random password, then `signInEmail` with `rememberMe: false` and `returnHeaders: true`. It uses only documented calls that open-dpp already makes. It costs the Account row, a password that exists for a moment, and a session of exactly one day.

## 6. Tying a later sign-up to a Challenge Session that already exists (Onboarding)

On open-dpp, a sign-up ends signed in: `autoSignIn` is on by default, `requireEmailVerification` is off, so the sign-up response sets the session cookie ([`sign-up.ts` L403-L437](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/api/routes/sign-up.ts#L403-L437), [`email-password.mdx` L511-L522](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/authentication/email-password.mdx#L511-L522)). **(probe)** The client then goes to `/signin`, which sends a signed-in visitor on to `/` ([`Signup.vue` L124](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/client/src/view/auth/Signup.vue#L124), [`auth-guard.ts` L13-L30](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/client/src/router/auth-guard.ts#L13-L30)). The verification mail is sent as well, to the address the Participant typed. `POST /sign-up/email` is refused while the instance setting `signupEnabled` is off ([`auth.controller.ts` L24-L29](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/presentation/auth.controller.ts#L24-L29)).

### What better-auth offers

| Handle | What it sees | Limits |
|---|---|---|
| `databaseHooks.user.create.after(user, ctx)` | The new User, and the sign-up request: `ctx.path`, `ctx.body`, `ctx.headers`, `ctx.getCookie()`, `ctx.getSignedCookie()` | `ctx` is `null` for a User created outside an endpoint. An error thrown in it turns the sign-up into a 500 although the User is stored. |
| `databaseHooks.user.create.before(user, ctx)` | The same, before the insert. Its return value can add fields to the User. | The same `null` case. Throwing here does stop the sign-up. |
| `hooks.after` (one middleware for all endpoints) | `ctx.path`, the request, and `ctx.context.newSession` with the new User and session | Runs for every endpoint and also when the endpoint failed; `newSession` is then missing. |
| An extra key in the sign-up body | Readable as `ctx.body.<key>` in all three hooks | The client has to send it. Not stored. |
| A user field with `input: true` | Stored on the User from the sign-up body | The client has to send it, and can send anything. |
| The anonymous plugin's `onLinkAccount` | The anonymous User and the new User | Needs an anonymous session before sign-up. |

Sources and probe results:

- **Hook context.** A database hook gets the endpoint context of the request, typed `GenericEndpointContext | null` ([`with-hooks.ts` L38-L55](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/db/with-hooks.ts#L38-L55), [`init-options.ts` L1263-L1279](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/core/src/types/init-options.ts#L1263-L1279)). It is the context an endpoint hook gets, and for that the docs list path, body, headers, request and the cookie helpers ([`hooks.mdx` L124-L135](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/concepts/hooks.mdx#L124-L135), [L167-L186](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/concepts/hooks.mdx#L167-L186)). A sign-up sent with the cookie `challenge=…` showed that value in `user.create.after` through `ctx.getCookie("challenge")`. **(probe)**
- **`before` hook.** A returned `{ data }` replaces what is stored, and an `APIError` thrown in it aborts the creation ([`database.mdx` L854-L857](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/concepts/database.mdx#L854-L857), [L920-L922](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/concepts/database.mdx#L920-L922)). open-dpp's consent rule rejects a sign-up this way ([`user-legal-consent-hook.ts` L36-L41](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/users/infrastructure/user-legal-consent-hook.ts#L36-L41)).
- **`hooks.after` and `newSession`.** Documented in [`hooks.mdx` L67-L93](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/concepts/hooks.mdx#L67-L93) and [L204-L216](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/concepts/hooks.mdx#L204-L216). It takes one middleware, which branches on `ctx.path` ([L95-L122](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/concepts/hooks.mdx#L95-L122)). open-dpp's is empty today ([`auth.provider.ts` L316](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L316)). It saw the cookie and the new session; after a rejected sign-up it ran again without `newSession`. **(probe)**
- **Extra body key.** The sign-up handler takes the body as an open record and keeps only keys that are user fields ([`sign-up.ts` L192-L245](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/api/routes/sign-up.ts#L192-L245), [`schema.ts` L143-L214](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/db/schema.ts#L143-L214)). The key stays readable in the hook and is not stored. **(probe)** A key that is a user field with `input: true`, like `preferredLanguage` ([`auth.provider.ts` L197-L203](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L197-L203)), is stored. open-dpp's `termsAccepted` works exactly like the extra key ([`Signup.vue` L103-L106](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/client/src/view/auth/Signup.vue#L103-L106), [`user-legal-consent-hook.ts` L12-L43](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/users/infrastructure/user-legal-consent-hook.ts#L12-L43)).
- **A throwing `after` hook.** The sign-up answered 500 while the User, the Account and the session were stored. **(probe, memory adapter)** With a transaction, better-auth queues `after` hooks until after the commit ([`with-hooks.ts` L79-L97](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/db/with-hooks.ts#L79-L97)). open-dpp's `recordLastLogin` never throws for the same reason ([`user-last-login-hook.ts` L13-L19](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/users/infrastructure/user-last-login-hook.ts#L13-L19)).
- **Cookies.** Inside an endpoint or hook, better-auth offers `ctx.setCookie`, `ctx.setSignedCookie`, `ctx.getSignedCookie` ([`hooks.mdx` L167-L186](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/concepts/hooks.mdx#L167-L186)) and `ctx.context.createAuthCookie(name)` for a cookie with the auth cookies' prefix and attributes, as the `admin` plugin uses for `admin_session` ([`routes.ts` L1293-L1299](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/admin/routes.ts#L1293-L1299)). None of it is needed to *set* a cookie from a Nest controller; it matters only for reading one in a hook.
- **Anonymous plugin.** `onLinkAccount({ anonymousUser, newUser })` runs when a visitor with an anonymous session signs up or in, and the anonymous User is then deleted ([`anonymous/index.ts` L250-L357](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/plugins/anonymous/index.ts#L250-L357), [`anonymous.mdx` L81-L102](https://github.com/better-auth/better-auth/blob/v1.6.17/docs/content/docs/plugins/anonymous.mdx#L81-L102)). **(probe)** It does not fit Onboarding: an anonymous session is a session, and open-dpp's client keeps a signed-in visitor off `/signup` ([`auth-guard.ts` L18-L22](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/client/src/router/auth-guard.ts#L18-L22), [`router/index.ts` L52-L60](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/client/src/router/index.ts#L52-L60)). The deletion goes through better-auth's own `deleteUser`, which open-dpp blocks elsewhere (section 5).

### Recommendation

**The start flow sets its own HttpOnly cookie with an unguessable Challenge Session token. A `databaseHooks.user.create.after` hook reads it on the path `/sign-up/email` and writes the new User's id to the Challenge Session.**

Reasons:

- **The browser carries it by itself.** The cookie travels with the sign-up request; the sign-up form and the auth client stay as they are. An extra body key would need the client to know the Challenge Session and to send it.
- **It records the fact at the moment it happens**: this User was created in this Challenge Session. A Task such as "create your account" can complete from it.
- **Nothing is added to the User.** The link lives in the Challenge Session, as in section 4.
- **It fits how open-dpp writes hooks.** Hooks are free functions in the owning module's `infrastructure` folder that take the raw `Db`, because the auth factory has no access to the Nest graph ([`active-organization-gate.ts` L17-L27](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/infrastructure/active-organization-gate.ts#L17-L27), [`auth.provider.ts` L99-L106](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/auth/auth.provider.ts#L99-L106)).
- **An unguessable token needs no signature.** The hook looks the token up; an unknown one changes nothing.

What it costs:

- **A line in `auth.provider.ts`** and a hook function that must never throw and must do nothing without the cookie, with an unknown token, or while Challenge Mode is off.
- **The hook cannot use a Nest service.** It writes through the raw `Db`, or the auth factory gets a new dependency injected.
- **It covers sign-up only.** A Participant who signs in with an existing User creates no User, so no hook runs.

**Without any hook**, the same cookie is enough. After sign-up the browser holds both the Challenge cookie and the session cookie, so the first Challenge request that `AuthGuard` authenticates can bind the User. This needs nothing from better-auth and also covers a sign-in, but it learns of the User one request late and has to infer "created in this Challenge Session" from timestamps. Which of the two the start flow uses is that ticket's decision; better-auth supports both.

The Organization needs no tie of its own in Onboarding: the Participant creates it through `POST /organizations`, which runs `OrganizationsService.createOrganization` with the event (section 1).

## 7. Not verified

- **Inside open-dpp.** The probe ran better-auth 1.6.17 with the memory adapter in a bare Node script. It did not run through NestJS, the MongoDB adapter, or open-dpp's hooks. On `main`, open-dpp's own code and tests already run these calls on MongoDB: `createUser`, `createOrganization` with `userId`, and `signInEmail` with `returnHeaders`. Not run there: a server-only plugin endpoint, a User without an Account, and a hook that reads a cookie.
- **With the OAuth Provider on.** Its plugin has an `after` hook that matches every response that sets the session cookie and continues a pending authorize request ([`oauth-provider/src/oauth.ts` L526-L547](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/oauth-provider/src/oauth.ts#L526-L547)). It returns early when no authorize request is pending, which is the case for a server-only call. That was read, not run: the probe had no OAuth Provider plugin.
- **Types.** Whether the new endpoint appears typed on `auth.api` was not compiled. open-dpp casts `auth.api` to `any` for plugin endpoints today ([`organizations.repository.ts` L27](https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/apps/main/src/identity/organizations/infrastructure/adapters/organizations.repository.ts#L27)).
- **The client with a User who has no Account.** Only the backend's two password-confirmed flows were traced. The client was not run with such a User.
- **A throwing `after` hook under a MongoDB transaction.** Observed with the memory adapter only.
- **Expired session rows.** better-auth deletes an expired session when its cookie is presented again ([`session.ts` L367-L383](https://github.com/better-auth/better-auth/blob/v1.6.17/packages/better-auth/src/api/routes/session.ts#L367-L383)). Whether anything removes expired rows that are never presented again was not looked into.
- **The magic link plugin** was read, not run.
- **Rows that open-dpp writes for a new Organization** (Limits, Quotas, Templates and what they contain) were not listed by collection.

## Appendix: the probe

Two Node scripts imported the installed `better-auth` 1.6.17 and built an auth instance with `memoryAdapter`, `emailAndPassword`, `emailVerification.sendOnSignUp` with a mail function that only counts, the user fields `firstName` and `lastName` (required) and one field with `input: false`, logging `databaseHooks`, and the plugins `organization()`, `admin({})`, `oneTimeToken()`, in one run `anonymous()`, and the plugin from section 5. Calls went through `auth.api.*` or, where a request matters, through `auth.handler(new Request(…))`.

| # | Call | Observed |
|---|---|---|
| 1 | `createUser` without headers and password; `data` with `emailVerified: true`, an `input: false` field and an undeclared key | 1 `user` row, no other row. `emailVerified` true, the field stored, the undeclared key dropped. Hook path `/admin/create-user`. |
| 2 | `createUser` with `headers: new Headers()` | `UNAUTHORIZED` |
| 3 | `createOrganization` with `userId`, no headers | 1 `organization`, 1 `member` with role `owner` |
| 4 | `impersonateUser` without headers | `UNAUTHORIZED` |
| 5 | Server-only endpoint, `returnHeaders: true` | Cookies `better-auth.session_token` and `better-auth.dont_remember`, both without `Max-Age`. `getSession` resolves the User. 1 `session` row, 24 h, empty `ipAddress` and `userAgent`. Hook path `virtual:`. |
| 6 | `POST` to a guessed URL of that endpoint | 404; the `auth.api` function has no `path` |
| 7 | `internalAdapter.createSession` outside an endpoint, cookie signed with `makeSignature` | Hook context `null`. `getSession` resolves the User. |
| 8 | Session with 2 h to live, then `getSession` | With `dont_remember`: 2 h left. Without: 168 h left. |
| 9 | `createUser` with a random password, then `signInEmail` | +1 `user`, +1 `account`, +1 `session`. No mail. Cookie with `Max-Age=604800`. |
| 10 | `impersonateUser` with an admin's session cookie | Sets `admin_session` (`Max-Age=604800`), a new `session_token` and `dont_remember`. Session has `impersonatedBy`, 60 min. |
| 11 | `POST /sign-up/email` with the cookie `challenge=cs_123` and the body keys `challengeSessionId` and `termsAccepted` | 200 with a session cookie. `user.create.after` and `hooks.after` read the cookie; the hook reads the body key. Neither key is stored. 1 verification mail, 0 `verification` rows. |
| 12 | `POST /sign-up/email` that sets the `input: false` field | 400 `FIELD_NOT_ALLOWED`. `hooks.after` runs without `newSession`. |
| 13 | One-time token | `generate` without a session: `UNAUTHORIZED`. `verification` rows 0, then 1, then 0. `verify` sets `session_token` with `Max-Age=604800`. |
| 14 | Sign-up with a `user.create.after` hook that throws | 500; `user`, `account` and `session` rows exist |
| 15 | `auth.api.signUpEmail` from the server | Hook path `/sign-up/email` |
| 16 | `POST /sign-in/anonymous`, then a sign-up with that cookie | 1 `user` (`isAnonymous: true`, name "Anonymous", no `firstName`), 1 `session`, no `account`. After the sign-up: `onLinkAccount` called once, the anonymous User gone. |
| 17 | Two sign-ins in a row with the first one's cookie | 2 `session` rows; the first still resolves |
