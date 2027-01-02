# @open-dpp/main

## 7.20.3

### Patch Changes

- [#1628](https://github.com/open-dpp/open-dpp/pull/1628) [`5862892`](https://github.com/open-dpp/open-dpp/commit/5862892da399062ee19caafcdb3195ea785e0cf7) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `langchain` ^1.6.14 → ^1.6.16

- [#1631](https://github.com/open-dpp/open-dpp/pull/1631) [`4c6721e`](https://github.com/open-dpp/open-dpp/commit/4c6721e42199167a0a769e9eb8edb51656d406a1) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/client: `jsdom` ^27.4.0 → ^31.3.0 (dev)
  - @open-dpp/main: `jsdom` ^27.4.0 → ^31.3.0

- [#1633](https://github.com/open-dpp/open-dpp/pull/1633) [`6cdf9f7`](https://github.com/open-dpp/open-dpp/commit/6cdf9f75f9dbcc0e061f1ac38aadb8db31e21e3a) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `mjml-core` ^4.18.0 → ^5.4.1
  - @open-dpp/main: `@types/mjml-core` ^4.15.2 → ^5.1.1 (dev)

## 7.20.2

No changes in this release.

## 7.20.1

### Patch Changes

- [#1614](https://github.com/open-dpp/open-dpp/pull/1614) [`6559c31`](https://github.com/open-dpp/open-dpp/commit/6559c314bc69c14191bdb70fa7c1068e69c76541) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `mongodb` ~7.9 → ~7.10.1
  - @open-dpp/main: `mongoose` ^9.13.7 → ^9.14.2

- [#1600](https://github.com/open-dpp/open-dpp/pull/1600) [`59caf47`](https://github.com/open-dpp/open-dpp/commit/59caf47d84af9917a5aae74e9135d431613692c9) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `archiver` ^7.0.1 → ^8.0.0
  - @open-dpp/main: `@types/archiver` ^7.0.0 → ^8.0.0 (dev)

- [#1614](https://github.com/open-dpp/open-dpp/pull/1614) [`6559c31`](https://github.com/open-dpp/open-dpp/commit/6559c314bc69c14191bdb70fa7c1068e69c76541) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `http-proxy-3` ^1.23.3 → ^2.0.2

## 7.20.0

### Minor Changes

- [#1084](https://github.com/open-dpp/open-dpp/pull/1084) [`fdbf45a`](https://github.com/open-dpp/open-dpp/commit/fdbf45aa66e685f97e9cd50d409b1131668cc709) Thanks [@florianBieck](https://github.com/florianBieck)! - Mail is optional. `OPEN_DPP_MAIL_HOST` is no longer required: without it the backend starts, warns once, and writes each mail's type, recipient, subject and links to the log instead of sending, at every `OPEN_DPP_LOG_LEVEL`. `OPEN_DPP_MAIL_PORT` defaults to `587` (implicit TLS on `465`), `OPEN_DPP_MAIL_USER` / `OPEN_DPP_MAIL_PASSWORD` are optional but belong together (no `AUTH` when both are unset), and `OPEN_DPP_MAIL_SENDER_ADDRESS` is only required once a host is set. The Mailpit-only variables `OPEN_DPP_MAIL_MAILPIT_SMTP_AUTH` / `OPEN_DPP_MAIL_MAILPIT_SMTP_ALLOW_INSECURE` were dropped from the env schema (compose still reads them).
  
  New admin instance setting `mailEnabled` (third toggle on the Settings page, lockable via `OPEN_DPP_INSTANCE_MAIL_ENABLED`, forced off while no SMTP host is set) and a 60 s per-replica cache for instance settings. Users see the same frontend whether mail is on or off: every mail-dependent flow still runs, and while mail is off its links land in the log for an admin to hand over.
  
  Mailpit was removed from the example deployment and moved behind the `mail` compose profile in the development stack (`COMPOSE_PROFILES=mail` in `.env.dev`). See the Production setup guide for SMTP setup and the security note on logged links.
  
  **Upgrading:** an existing `.env` for the example deployment still points `OPEN_DPP_MAIL_HOST` at `mailpit`, a service that no longer exists, so every mail fails to send. Comment out the `OPEN_DPP_MAIL_*` block (mail off, links logged) or point it at your SMTP server. `scripts/setup.sh` leaves an existing `.env` untouched, so re-running it does not fix this. In the development stack, an existing `.env.dev` with the mail variables set needs `COMPOSE_PROFILES=mail` added, or `make dev` no longer starts Mailpit. If only one of `OPEN_DPP_MAIL_USER` and `OPEN_DPP_MAIL_PASSWORD` has a value, the backend no longer starts: set both, or neither for a relay without authentication.

## 7.19.0

No changes in this release.

## 7.18.0

### Minor Changes

- [#1587](https://github.com/open-dpp/open-dpp/pull/1587) [`1520aa5`](https://github.com/open-dpp/open-dpp/commit/1520aa57470512626dfbe8239cc130240261641e) Thanks [@florianBieck](https://github.com/florianBieck)! - The passport limit of an organization now applies per calendar year instead of to all passports it ever had. It counts the passports created in the current year that still exist, drafts included, and starts over on 1 January. Deleting a draft frees its place only in the year it was created. A limit of `0` still means unlimited.
  
  A migration keeps the limit of every organization and starts its count with the passports created so far this year, so no organization has less room than before. `OPEN_DPP_DEFAULT_MODEL_CREATE_CAP` keeps its name and is now the default number of passports per organization and calendar year. The year turns at midnight in the time zone of the server, which is UTC in the published image and can be changed with `TZ`.
  
  `GET /policies/organizations/:organizationId` now returns `reset` for `PASSPORT_CREATE_LIMIT`, and a 429 `limit_exceeded` answer carries `reset` for the passport limit and the AI tokens. Both also carry the new `resetDate`, the date of `reset` on the calendar of the server. The usage page and the messages about a reached limit show that date.

## 7.17.4

### Patch Changes

- [#1597](https://github.com/open-dpp/open-dpp/pull/1597) [`23dab1f`](https://github.com/open-dpp/open-dpp/commit/23dab1ff30d9f19a7762720c07ab1b8c12ebb4ea) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@langchain/mistralai` ^0.2.3 → ^1.2.2

- [#1601](https://github.com/open-dpp/open-dpp/pull/1601) [`fc4bb51`](https://github.com/open-dpp/open-dpp/commit/fc4bb51686d7093ffd299bfb2787d4ccae467af5) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `cpx2` ^2.0.0 → ^9.1.1

- [#1601](https://github.com/open-dpp/open-dpp/pull/1601) [`fc4bb51`](https://github.com/open-dpp/open-dpp/commit/fc4bb51686d7093ffd299bfb2787d4ccae467af5) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `file-type` ^21.3.4 → ^22.4.0

## 7.17.3

### Patch Changes

- [#1575](https://github.com/open-dpp/open-dpp/pull/1575) [`8fb3e38`](https://github.com/open-dpp/open-dpp/commit/8fb3e38089bf44ef66949829f4663525d1216bbf) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@nestjs/serve-static` ^12.1.1 → ^12.1.2

- [#1578](https://github.com/open-dpp/open-dpp/pull/1578) [`eb96fb7`](https://github.com/open-dpp/open-dpp/commit/eb96fb77da7a198ce52254893fd0d07c477562ec) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `langchain` ^1.6.13 → ^1.6.14

- [#1578](https://github.com/open-dpp/open-dpp/pull/1578) [`eb96fb7`](https://github.com/open-dpp/open-dpp/commit/eb96fb77da7a198ce52254893fd0d07c477562ec) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `nodemailer` ^10.6.8 → ^10.6.11

- [#1590](https://github.com/open-dpp/open-dpp/pull/1590) [`2e82ca3`](https://github.com/open-dpp/open-dpp/commit/2e82ca37a1b4bf5bacb54557dc86fdbf60a262a6) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@nestjs/swagger` ^12.1.3 → ^12.2.0

- [#1591](https://github.com/open-dpp/open-dpp/pull/1591) [`f778863`](https://github.com/open-dpp/open-dpp/commit/f7788636f3ba38338e843dc59c3afd7d04333500) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/client: `axios` ^1.22.0 → ^1.23.0
  - @open-dpp/main: `axios` ^1.22.0 → ^1.23.0
  - @open-dpp/api-client: `axios` ^1.22.0 → ^1.23.0

- [#1594](https://github.com/open-dpp/open-dpp/pull/1594) [`a4fbcba`](https://github.com/open-dpp/open-dpp/commit/a4fbcbac63b9f3ea3576ec3deff988f8269116f9) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@nestjs/common` ^12.7.3 → ^12.7.6
  - @open-dpp/main: `@nestjs/config` ^12.1.1 → ^12.1.2
  - @open-dpp/main: `@nestjs/core` ^12.7.3 → ^12.7.6
  - @open-dpp/main: `@nestjs/platform-express` ^12.7.3 → ^12.7.6
  - @open-dpp/main: `@nestjs/platform-socket.io` ^12.7.3 → ^12.7.6
  - @open-dpp/main: `@nestjs/websockets` ^12.7.3 → ^12.7.6
  - @open-dpp/main: `@nestjs/cli` ^12.0.15 → ^12.1.0 (dev)
  - @open-dpp/main: `@nestjs/schematics` ^12.0.17 → ^12.1.0 (dev)
  - @open-dpp/main: `@nestjs/testing` ^12.7.3 → ^12.7.6 (dev)
  - @open-dpp/env: `@nestjs/common` ^12.7.3 → ^12.7.6
  - @open-dpp/env: `@nestjs/config` ^12.1.1 → ^12.1.2
  - @open-dpp/env: `@nestjs/core` ^12.7.3 → ^12.7.6
  - @open-dpp/exception: `@nestjs/common` ^12.7.3 → ^12.7.6
  - @open-dpp/exception: `@nestjs/core` ^12.7.3 → ^12.7.6
  - @open-dpp/exception: `@nestjs/testing` ^12.7.3 → ^12.7.6 (dev)
  - @open-dpp/testing: `@nestjs/common` ^12.7.3 → ^12.7.6
  - @open-dpp/testing: `@nestjs/config` ^12.1.1 → ^12.1.2
  - @open-dpp/testing: `@nestjs/core` ^12.7.3 → ^12.7.6

- [#1595](https://github.com/open-dpp/open-dpp/pull/1595) [`8309ee3`](https://github.com/open-dpp/open-dpp/commit/8309ee3be207c08db6f36dbed58485da9e2ddcf1) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@langchain/langgraph` ^0.4.10 → ^1.8.2

## 7.17.2

### Patch Changes

- [#1583](https://github.com/open-dpp/open-dpp/pull/1583) [`64bc1ca`](https://github.com/open-dpp/open-dpp/commit/64bc1caa6906a9e315e5506e06436173ababdcbb) Thanks [@florianBieck](https://github.com/florianBieck)! - The German texts in the app and in the mails now address the user with "Sie" everywhere. Before, about 40 texts in the app, most of them for guest access and the account, and the mails about guest access and email changes used "du".

## 7.17.1

### Patch Changes

- [#1311](https://github.com/open-dpp/open-dpp/pull/1311) [`9793f28`](https://github.com/open-dpp/open-dpp/commit/9793f28dfa009c900cb704834bded1fef6be51c6) Thanks [@florianBieck](https://github.com/florianBieck)! - Update `mongoose` to 9.13.7 and the MongoDB driver to 7.9.1, from the 7.9 line this mongoose release requires. The mongoose release is patched against nine security advisories: prototype pollution and access to inherited properties through document, update, virtual and discriminator paths (GHSA-8332-j7wj-wjw4, GHSA-664h-wqgq-64gw, GHSA-6972-9mcm-vhwj, GHSA-wr5m-5jph-8m96), filters that `sanitizeFilter` left unsanitized (GHSA-pcrw-h46h-c93h, GHSA-gg4r-jv3p-qx3c, GHSA-25v4-hrwm-qj9f), and projections that `sanitizeProjection` left unsanitized (GHSA-5554-xpxf-j3jr, GHSA-xfcm-rmv3-crmq). The driver release is patched against five vulnerabilities of its own, among them connection URI credentials that could appear in error messages (CVE-2026-129930) and, for `mongodb+srv://` URIs, database traffic that a crafted DNS record could redirect (CVE-2026-126837). What changes for an instance:
  
  - **Check `OPEN_DPP_MONGODB_URI` for an unescaped `@`.** A user name or password that contains `@` has to be percent-encoded as `%40`. The driver accepted the unescaped form before and now rejects the URI with `Invalid connection string`, so the backend does not start. Instances configured through `OPEN_DPP_MONGODB_HOST`, `OPEN_DPP_MONGODB_PORT`, `OPEN_DPP_MONGODB_USER` and `OPEN_DPP_MONGODB_PASSWORD` are not affected.
  - The driver no longer connects to MongoDB 4.2. It needs MongoDB 4.4 or later; the compose files use MongoDB 7.
  - A `timeoutMS` option in `OPEN_DPP_MONGODB_URI` no longer has an effect and logs a deprecation warning.
  - Error messages about an invalid connection URI no longer contain the URI.
  
  Update dependencies:
  
  - @open-dpp/main: `mongodb` ~7.2 → ~7.9
  - @open-dpp/main: `mongoose` ^9.7.0 → ^9.13.7

## 7.17.0

### Minor Changes

- [#1444](https://github.com/open-dpp/open-dpp/pull/1444) [`840b28b`](https://github.com/open-dpp/open-dpp/commit/840b28bf562a395d89e5cb401bab0d0ee67a256c) Thanks [@florianBieck](https://github.com/florianBieck)! - How many passports, bytes of media and Members an Organization has is now stored with its limits, instead of being counted on every request. Passports and media change the stored usage in the transaction that writes them. Members are counted again after every Member change; if that count fails, the change stays, the failure is logged, and the next Member change or the recount endpoint below corrects the usage. The limits behave as before, with one exception: two passports created at the same moment can no longer both take the last free place. A media upload is still checked against the storage used before it, so the upload that fills the storage can go past the limit.
  
  Media uploads and deletes now run in one transaction with the usage. An upload that is refused, or whose media cannot be saved, removes its file from the bucket again. The file stays in two cases: when the commit of the transaction fails, because the media may be stored then, and when the removal itself fails, which is logged. A delete removes the media first and its stored file after that: if the file cannot be removed, the media is gone and the unused file stays in the bucket, where before the media stayed.
  
  A migration stores the usage of every existing Organization and removes policy documents that concurrent requests had created twice for one Organization.
  
  New endpoint for instance admins: `POST /api/v2/policies/organizations/:organizationId/recount` recounts the usage of one Organization from its passports, media and Members, logs a warning for each value it corrects, and answers like `GET /api/v2/policies/organizations/:organizationId`. `@open-dpp/api-client` has it as `policies.recount(organizationId)`.
  
  After a rollback to a release that does not store the usage, followed by another upgrade, the stored usage misses every write made in between. Call the recount endpoint for each Organization to correct it.
  
  The better-auth routes `POST /api/v2/auth/organization/leave` and `POST /api/v2/auth/organization/remove-member` now answer with a 403, like the other routes the app replaces with endpoints of its own. A Member is removed through `DELETE /api/v2/organizations/members/:id`. The app itself never used either route.
  
  AI token usage is recorded in a transaction: tokens spent by chats that run at the same time are all counted, and the monthly reset no longer overwrites tokens that are recorded at the same moment.

## 7.16.1

### Patch Changes

- [#1569](https://github.com/open-dpp/open-dpp/pull/1569) [`d6db1e7`](https://github.com/open-dpp/open-dpp/commit/d6db1e73f9d012e8f968039a204350374fcdc857) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@langchain/core` ^1.5.6 → ^1.5.7

- [#1569](https://github.com/open-dpp/open-dpp/pull/1569) [`d6db1e7`](https://github.com/open-dpp/open-dpp/commit/d6db1e73f9d012e8f968039a204350374fcdc857) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@nestjs/axios` ^12.0.2 → ^12.0.3

- [#1570](https://github.com/open-dpp/open-dpp/pull/1570) [`172a62b`](https://github.com/open-dpp/open-dpp/commit/172a62b9010abf73c7c8e4b394849f72e5d0e9fa) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@nestjs/event-emitter` ^12.0.3 → ^12.0.4

- [#1571](https://github.com/open-dpp/open-dpp/pull/1571) [`32bac13`](https://github.com/open-dpp/open-dpp/commit/32bac13005b91de39aaa9bbb635d2aaf86d8b674) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@nestjs/mongoose` ^12.0.2 → ^12.0.3
  - @open-dpp/testing: `@nestjs/mongoose` ^12.0.2 → ^12.0.3

## 7.16.0

### Minor Changes

- [#1214](https://github.com/open-dpp/open-dpp/pull/1214) [`19a1dd0`](https://github.com/open-dpp/open-dpp/commit/19a1dd00239f2059f34c337534f05e732dac4c08) Thanks [@florianBieck](https://github.com/florianBieck)! - Update the better-auth packages to 1.7.32, which closes their open security advisories. What changes for an instance:
  
  - **OAuth Provider, action needed for some Trusted Clients:** the provider now accepts the Trusted Client's secret in one position only. The new optional `OPEN_DPP_OAUTH_PROVIDER_CLIENT_AUTH_METHOD` names it: `client_secret_basic` (HTTP Basic header, the default) or `client_secret_post` (form body). Set it to `client_secret_post` if the Trusted Client sends its secret in the form body, otherwise its token requests fail with `invalid_client`. Discovery advertises the registered method only.
  - OAuth Provider, token endpoint: a replayed authorization code is answered with `400 invalid_grant` (was `401 invalid_grant`) and also revokes the refresh token it yielded. A wrong `code_verifier` is answered with `400 invalid_grant` (was `401 invalid_request`). A `resource` other than the issuer is `400 invalid_target`. Revoking a JWT access token is refused with `400 unsupported_token_type` (was accepted without effect). A `code_challenge_method` other than `S256` comes back on the redirect URI as `invalid_request`.
  - OAuth Provider, tokens: access tokens carry the header `typ: at+jwt` and the claims `client_id` and `jti`, id tokens carry `at_hash`. A refresh keeps the `resource` of the code exchange. `userinfo` and introspection stop answering for an access token once the session it was issued in has ended; API access with it still lasts until it expires.
  - OAuth Provider, redirect URIs: a registered redirect URI matches exactly, the port of a loopback address included.
  - Organizations: Members whose role may not invite no longer see the pending invitations of their Organization.
  - Email change: a verification link sent before the update no longer completes the change; it has to be requested again. Opening a verification link no longer signs the User in.
  - MongoDB: better-auth creates the indexes its collections need at startup, in the background. A database user without the `createIndex` privilege gets an error in the log, not a failed start.
  - Rate limiting: better-auth tells clients apart by `X-Forwarded-For` only while the header holds a single address. Behind more than one proxy hop, its limits on sign-in, sign-up and password reset count all requests together; `OPEN_DPP_TRUST_PROXY` does not change that. See the note on `OPEN_DPP_TRUST_PROXY` in the configuration reference.
  
  Update dependencies:
  
  - @open-dpp/client: `@better-auth/api-key` ^1.6.17 → ^1.7.32
  - @open-dpp/client: `better-auth` ^1.6.17 → ^1.7.32
  - @open-dpp/main: `@better-auth/api-key` ^1.6.17 → ^1.7.32
  - @open-dpp/main: `@better-auth/core` ^1.6.17 → ^1.7.32
  - @open-dpp/main: `@better-auth/oauth-provider` ^1.6.17 → ^1.7.32
  - @open-dpp/main: `better-auth` ^1.6.17 → ^1.7.32

## 7.15.4

### Patch Changes

- [#1556](https://github.com/open-dpp/open-dpp/pull/1556) [`7d8b9bf`](https://github.com/open-dpp/open-dpp/commit/7d8b9bf4690c86f7de953d5b0f92bb761addbbbc) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/client: `dompurify` ^3.5.1 → ^3.5.2
  - @open-dpp/main: `dompurify` ^3.5.1 → ^3.5.2

## 7.15.3

No changes in this release.

## 7.15.2

### Patch Changes

- [#1544](https://github.com/open-dpp/open-dpp/pull/1544) [`2828780`](https://github.com/open-dpp/open-dpp/commit/28287800defe52b2f2002f278488441689b9546b) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `nodemailer` ^10.6.7 → ^10.6.8

- [#1545](https://github.com/open-dpp/open-dpp/pull/1545) [`6012afc`](https://github.com/open-dpp/open-dpp/commit/6012afcbdbf110bce879f6ea7ce9cb03425235de) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `mongodb-memory-server` ^12.0.0 → ^12.1.0 (dev)

## 7.15.1

### Patch Changes

- [#1534](https://github.com/open-dpp/open-dpp/pull/1534) [`9dc960b`](https://github.com/open-dpp/open-dpp/commit/9dc960b96dbeb3b39c01e4b6c94e88bd42a5432c) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `langchain` ^1.6.12 → ^1.6.13

- [#1537](https://github.com/open-dpp/open-dpp/pull/1537) [`bc02fc7`](https://github.com/open-dpp/open-dpp/commit/bc02fc75e9fe91f494590d2af45fb8cc946b5636) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@nestjs/common` ^12.7.2 → ^12.7.3
  - @open-dpp/main: `@nestjs/core` ^12.7.2 → ^12.7.3
  - @open-dpp/main: `@nestjs/platform-express` ^12.7.2 → ^12.7.3
  - @open-dpp/main: `@nestjs/platform-socket.io` ^12.7.2 → ^12.7.3
  - @open-dpp/main: `@nestjs/websockets` ^12.7.2 → ^12.7.3
  - @open-dpp/main: `@nestjs/testing` ^12.7.2 → ^12.7.3 (dev)
  - @open-dpp/env: `@nestjs/common` ^12.7.2 → ^12.7.3
  - @open-dpp/env: `@nestjs/core` ^12.7.2 → ^12.7.3
  - @open-dpp/exception: `@nestjs/common` ^12.7.2 → ^12.7.3
  - @open-dpp/exception: `@nestjs/core` ^12.7.2 → ^12.7.3
  - @open-dpp/exception: `@nestjs/testing` ^12.7.2 → ^12.7.3 (dev)
  - @open-dpp/testing: `@nestjs/common` ^12.7.2 → ^12.7.3
  - @open-dpp/testing: `@nestjs/core` ^12.7.2 → ^12.7.3

## 7.15.0

### Minor Changes

- [#817](https://github.com/open-dpp/open-dpp/pull/817) [`e71c88d`](https://github.com/open-dpp/open-dpp/commit/e71c88dbde85ab31869b3758916839f8df8ee190) Thanks [@florianBieck](https://github.com/florianBieck)! - Public passport media is now keyed on permalinks, and bare media access is locked down.
  
  **Breaking API changes**
  
  - Removed the identifier-keyed media routes `POST /media/dpp/{upi}/{dataFieldId}`, `GET /media/dpp/{upi}/{dataFieldId}/info` and `GET /media/dpp/{upi}/{dataFieldId}/download`, together with the api-client methods `uploadDppMedia`, `getMediaInfoOfDataField` and `downloadMediaOfDataField`.
  - `GET /media/{id}/info`, `GET /media/{id}/download` and `DELETE /media/{id}` now require a session and membership of the organization that owns the media. Anonymous embeds of these URLs stop working.
  - New passports no longer receive an auto-created internal (`OPEN_DPP_UUID`) identifier. Internal identifiers remain available as user-created records and are deletable while the passport is a draft. Existing auto-created rows are left untouched.
  - Removed `GET /passports/{id}/unique-product-identifier`; the AI chat resolves the passport through the permalink instead.
  
  **New**
  
  - `GET /media/permalink/{permalinkIdOrSlug}/by-id/{mediaId}/info` and `.../download` serve a passport's media anonymously through one of its permalinks. Only media the passport references (a File element value or a shell default thumbnail) is reachable, and access ends when the permalink is deleted or the passport unpublished. Members of the owning organization can preview a draft's media the same way. api-client: `getPermalinkMediaInfo`, `downloadPermalinkMedia`.
  - `GET /branding/logo/{mediaId}` serves an organization's designated logo anonymously. api-client: `branding.downloadLogo`.
  - Media responses carry hardened headers (`X-Content-Type-Options: nosniff`, content type clamped to the upload allowlist).

## 7.14.4

### Patch Changes

- [#1377](https://github.com/open-dpp/open-dpp/pull/1377) [`aec3a7c`](https://github.com/open-dpp/open-dpp/commit/aec3a7c3ed925c781610733245050bb0a06c2669) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/client: `dompurify` ^3.5.0 → ^3.5.1
  - @open-dpp/main: `dompurify` ^3.5.0 → ^3.5.1

## 7.14.3

### Patch Changes

- [#1520](https://github.com/open-dpp/open-dpp/pull/1520) [`c3ce86f`](https://github.com/open-dpp/open-dpp/commit/c3ce86f68e7d15403edaa92f3dd57be8864104b3) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@types/supertest` ^6.0.3 → ^7.2.1 (dev)
  - @open-dpp/main: `supertest` ^7.2.2 → ^7.3.2 (dev)
  - @open-dpp/testing: `@types/supertest` ^6.0.3 → ^7.2.1 (dev)

## 7.14.2

### Patch Changes

- [#1517](https://github.com/open-dpp/open-dpp/pull/1517) [`ee6bd5a`](https://github.com/open-dpp/open-dpp/commit/ee6bd5aa24d6b11e6575c18c3b702bccee21860b) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@langchain/core` ^1.5.5 → ^1.5.6

- [#1519](https://github.com/open-dpp/open-dpp/pull/1519) [`9b8c7f5`](https://github.com/open-dpp/open-dpp/commit/9b8c7f594615bf1b0a6e67e4cdac0da0fdf41b8c) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@nestjs/common` ^12.6.3 → ^12.7.2
  - @open-dpp/main: `@nestjs/core` ^12.6.3 → ^12.7.2
  - @open-dpp/main: `@nestjs/platform-express` ^12.6.3 → ^12.7.2
  - @open-dpp/main: `@nestjs/platform-socket.io` ^12.6.3 → ^12.7.2
  - @open-dpp/main: `@nestjs/websockets` ^12.6.3 → ^12.7.2
  - @open-dpp/main: `@nestjs/testing` ^12.6.3 → ^12.7.2 (dev)
  - @open-dpp/env: `@nestjs/common` ^12.6.3 → ^12.7.2
  - @open-dpp/env: `@nestjs/core` ^12.6.3 → ^12.7.2
  - @open-dpp/exception: `@nestjs/common` ^12.6.3 → ^12.7.2
  - @open-dpp/exception: `@nestjs/core` ^12.6.3 → ^12.7.2
  - @open-dpp/exception: `@nestjs/testing` ^12.6.3 → ^12.7.2 (dev)
  - @open-dpp/testing: `@nestjs/common` ^12.6.3 → ^12.7.2
  - @open-dpp/testing: `@nestjs/core` ^12.6.3 → ^12.7.2

## 7.14.1

### Patch Changes

- [#1358](https://github.com/open-dpp/open-dpp/pull/1358) [`da982be`](https://github.com/open-dpp/open-dpp/commit/da982be1e30143de05b349617b56dd11a25ecf9c) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@types/node` ^26.6.11 → ^26.6.12 (dev)
  - @open-dpp/api-client: `@types/node` ^26.6.11 → ^26.6.12 (dev)
  - @open-dpp/dto: `@types/node` ^26.6.11 → ^26.6.12 (dev)

## 7.14.0

### Minor Changes

- [#1431](https://github.com/open-dpp/open-dpp/pull/1431) [`edf7dce`](https://github.com/open-dpp/open-dpp/commit/edf7dced9823314ef58d9c97db98afd65273362f) Thanks [@mr42](https://github.com/mr42)! - Passports and templates can hold multi-language text fields, based on the Multi-Language Property of the Asset Administration Shell.
  
  - Add a "Multi-language text field" to a section, a subsection or a table column, with one text per language.
  - Edit its texts in the field editor or directly in a table cell.
  - The Value column of the editor's element tree shows its text.
  - The public view shows the text in the viewer's language, with a fallback to English or the first available language.
  - The activity history lists the changed texts per language.
  
  The API now rejects a multi-language property that holds two texts for the same language.

## 7.13.5

### Patch Changes

- [#1499](https://github.com/open-dpp/open-dpp/pull/1499) [`98e2d88`](https://github.com/open-dpp/open-dpp/commit/98e2d884acb6426283e5ce54d9ef9b2849295b12) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@langchain/core` ^1.5.4 → ^1.5.5

- [#1500](https://github.com/open-dpp/open-dpp/pull/1500) [`d174a18`](https://github.com/open-dpp/open-dpp/commit/d174a189fa147815190ba982a4f51e79e93c446c) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `langchain` ^1.6.11 → ^1.6.12

## 7.13.4

### Patch Changes

- [#1312](https://github.com/open-dpp/open-dpp/pull/1312) [`3e6d6e2`](https://github.com/open-dpp/open-dpp/commit/3e6d6e286f78f7d51e188be0933939c854a18b41) Thanks [@florianBieck](https://github.com/florianBieck)! - Request validation moved to NestJS's built-in schema validation. A request with an invalid body, query parameter or path parameter is still answered with 400; the response body is now the NestJS standard one, `{ "statusCode": 400, "error": "Bad Request", "message": ["newEmail: Invalid email address"] }`, with one message per problem, prefixed by the field it concerns. The former body, `{ "message": "Validation failed", "errors": [...] }` with the raw Zod issues, is no longer sent. Keys named `__proto__`, `prototype` or `constructor` are now removed from a request body or query before it is validated.

## 7.13.3

### Patch Changes

- [#1491](https://github.com/open-dpp/open-dpp/pull/1491) [`62f9b21`](https://github.com/open-dpp/open-dpp/commit/62f9b218d71286a2db6e7c2c1df37b49cc59edea) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `nodemailer` ^10.6.6 → ^10.6.7

- [#1493](https://github.com/open-dpp/open-dpp/pull/1493) [`3db7d03`](https://github.com/open-dpp/open-dpp/commit/3db7d0389e7d966d85702fdfdf99826064d2f6b7) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/client: `axios` ^1.21.1 → ^1.22.0
  - @open-dpp/main: `axios` ^1.21.1 → ^1.22.0
  - @open-dpp/api-client: `axios` ^1.21.1 → ^1.22.0

- [#1495](https://github.com/open-dpp/open-dpp/pull/1495) [`cb8429a`](https://github.com/open-dpp/open-dpp/commit/cb8429a530bc44b2f1ea179f35b3b9fb6d2be694) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `mongodb-memory-server` ^11.5.0 → ^12.0.0 (dev)

## 7.13.2

### Patch Changes

- [#1461](https://github.com/open-dpp/open-dpp/pull/1461) [`a26b8d1`](https://github.com/open-dpp/open-dpp/commit/a26b8d1b74267fddca8203fb80f8a64cd156d710) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `nodemailer` ^10.6.4 → ^10.6.6

- [#1485](https://github.com/open-dpp/open-dpp/pull/1485) [`aea4377`](https://github.com/open-dpp/open-dpp/commit/aea43775f73a49c6de0c0b1b5ff5e5ed803b4b9f) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `mongodb-memory-server` ^11.4.0 → ^11.5.0 (dev)

## 7.13.1

### Patch Changes

- [#1441](https://github.com/open-dpp/open-dpp/pull/1441) [`485f284`](https://github.com/open-dpp/open-dpp/commit/485f284ee8c29f9fb81085c4bafd465a9db60d04) Thanks [@Aschenbath](https://github.com/Aschenbath)! - Keep activity history in sync with saved changes. Rolled-back changes no longer leave history entries, and retrying a save after a write conflict no longer fails on its own duplicate entry.

## 7.13.0

### Minor Changes

- [#1394](https://github.com/open-dpp/open-dpp/pull/1394) [`427ff87`](https://github.com/open-dpp/open-dpp/commit/427ff872cd16e8672f2fe7f2ca7f15d2d9c0f1c7) Thanks [@mr42](https://github.com/mr42)! - Add an optional EU semantic marking (`euSemantic`) to templates and passports.
  
  - It records which EU semantic model a document originated from: core version, product group and optional product sub-group, each with its version.
  - It is read from imported JSON files (export format `6.0`) and included in exports. An invalid marking rejects the import. It cannot be set or edited in the UI.
  - Template copies keep it, and passports created from a template inherit it.
  - `GET /templates` and `GET /passports` can filter by `coreVersion`, `productGroup`, `productGroupVersion`, `productSubGroup` and `productSubGroupVersion`, also through the API client.
  - Existing templates and passports are not marked retroactively.
  
  The marking states origin only and is not proof of compliance.

- [#1399](https://github.com/open-dpp/open-dpp/pull/1399) [`6c83902`](https://github.com/open-dpp/open-dpp/commit/6c83902d4339ebd85490dfef0cc8e5d2b5a7439a) Thanks [@mr42](https://github.com/mr42)! - The tree in the editor shows the value of each property in a new "Value" column, so members can read values without opening every element. Dates, numbers and the other types are formatted as in the table editor, and a long value is cut to one line with the full text on hover. The column stays empty for elements that are not properties, for properties without a value, and for properties the member is not allowed to read. The values are read-only for now.

## 7.12.3

### Patch Changes

- [#1314](https://github.com/open-dpp/open-dpp/pull/1314) [`8077396`](https://github.com/open-dpp/open-dpp/commit/8077396d176351c8729ec78078d20adce433568c) Thanks [@florianBieck](https://github.com/florianBieck)! - The backend now shuts down cleanly when its container is stopped. On `SIGTERM` (`docker stop`, a redeploy) or `SIGINT` it stops taking new requests, finishes the HTTP requests that are still running, closes its MongoDB connection and exits with code 0. Until now the signal never reached the backend inside the image: Docker waited for the whole grace period and then killed it.
  
  What operators may notice about stopping:
  
  - While it shuts down, the backend refuses new connections. A request that arrives on a connection that is already open, for example from the pool of a reverse proxy, gets `503 Service Unavailable`.
  - AI chat connections are closed right away, so an answer that is still being generated is lost.
  - A request that is still running when the grace period ends is cut off, as before. A connection that was busy when the signal arrived can stay open for up to 6 seconds after its last response (HTTP keep-alive) and delays the exit by that long. Raise `stop_grace_period` if your requests can take longer than a few seconds.
  - If you start the image with your own command, run `/startup.sh` directly and not through `sh -c`: with a shell in front, the signal does not reach the backend.
  
  The backend also checks its routes at startup. It logs a warning for every route whose pattern overlaps an earlier one (8 at the moment); they describe the existing routing and need no action. Two handlers on the same route stop the start with an error.

## 7.12.2

### Patch Changes

- [#1433](https://github.com/open-dpp/open-dpp/pull/1433) [`68e79bd`](https://github.com/open-dpp/open-dpp/commit/68e79bd2afe4c7ae51d4a30a713666ff5d3e9586) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@rspack/core` ^2.3.6 → ^2.3.7 (dev)

- [#1438](https://github.com/open-dpp/open-dpp/pull/1438) [`aa016e4`](https://github.com/open-dpp/open-dpp/commit/aa016e4a2389431059904fe55674dcd00f2bc8c0) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@langchain/core` ^1.5.2 → ^1.5.4

- [#1438](https://github.com/open-dpp/open-dpp/pull/1438) [`aa016e4`](https://github.com/open-dpp/open-dpp/commit/aa016e4a2389431059904fe55674dcd00f2bc8c0) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `form-data` ^4.0.6 → ^4.0.7

- [#1438](https://github.com/open-dpp/open-dpp/pull/1438) [`aa016e4`](https://github.com/open-dpp/open-dpp/commit/aa016e4a2389431059904fe55674dcd00f2bc8c0) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `jsonata` ^2.3.1 → ^2.3.3

- [#1439](https://github.com/open-dpp/open-dpp/pull/1439) [`da963b8`](https://github.com/open-dpp/open-dpp/commit/da963b8a547fda15f5fd64387a61cbd417dc90ec) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `langchain` ^1.6.10 → ^1.6.11

## 7.12.1

### Patch Changes

- [#1405](https://github.com/open-dpp/open-dpp/pull/1405) [`c094af1`](https://github.com/open-dpp/open-dpp/commit/c094af10ee1a35280d49613cd6f866e03d680a81) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `fork-ts-checker-webpack-plugin` ^9.2.3 → ^9.2.4 (dev)

- [#1409](https://github.com/open-dpp/open-dpp/pull/1409) [`7858fb0`](https://github.com/open-dpp/open-dpp/commit/7858fb0c9e9e7c4f698517e9f219fda3a52e161f) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `nodemailer` ^10.6.3 → ^10.6.4

## 7.12.0

### Minor Changes

- [#1382](https://github.com/open-dpp/open-dpp/pull/1382) [`fdb835d`](https://github.com/open-dpp/open-dpp/commit/fdb835dcd62663fa769068fb1d3d766b7ccd2795) Thanks [@florianBieck](https://github.com/florianBieck)! - An instance can require a verified email address before a user creates an organization. Sign-up sends the verification email but does not wait for it, so until now a user with an unconfirmed or made-up address could set up organizations straight away.
  
  The new instance setting "Verified email required to create organizations" is off by default, so existing instances behave as before. An admin turns it on on the instance settings page, or the operator sets `OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_REQUIRES_VERIFIED_EMAIL` to `"true"` or `"false"`, which locks the setting on that page.
  
  While it is on:
  
  - `POST /organizations` answers `403 Forbidden` with the message "You must verify your email address before you can create an organization." to a user whose email address is not verified, whether the request carries a session cookie, an api key or an access token.
  - The create-organization page shows that user how to verify their address, with a button that sends the verification email again, instead of the form. The link in that email leads back to the page.
  - A user who verifies their address can create an organization right away, without signing in again.
  - Admins are exempt, as they are from the "Public creation of organizations enabled" setting. Users invited to an existing organization are not affected.
  
  `GET /instance-settings/public` returns the setting as `organizationCreationRequiresVerifiedEmail` to signed-in users.

### Patch Changes

- [#1382](https://github.com/open-dpp/open-dpp/pull/1382) [`b55baeb`](https://github.com/open-dpp/open-dpp/commit/b55baebbd95da4d6a7acdff61c512bb0565a263f) Thanks [@florianBieck](https://github.com/florianBieck)! - An instance setting that an environment variable overrides keeps its stored value. Until now, saving any other setting on the instance settings page wrote the variable's value into the database, so it stayed in force after the variable was removed. This affected `OPEN_DPP_INSTANCE_SIGNUP_ENABLED`, `OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_ENABLED` and `OPEN_DPP_PERMALINK_BASE_URL`.

## 7.11.0

### Minor Changes

- [#1362](https://github.com/open-dpp/open-dpp/pull/1362) [`6dd2502`](https://github.com/open-dpp/open-dpp/commit/6dd2502ddc6339803179e74003f68222761199d5) Thanks [@florianBieck](https://github.com/florianBieck)! - Users can delete their own account in the new "Danger zone" of the profile and the guest profile, after confirming with their password. The deletion is immediate and irreversible: it removes the user, their sessions, memberships, API keys, Trusted Client tokens, pending email change, password-reset links, the invitations they sent or received and the guest access granted to them, and it clears the IP address of their traceability events. Organizations, passports, templates and media stay, also when the user was their only owner. `DELETE /api/v2/users/me` (body `{ password }`) accepts only a browser session and allows three tries per hour. better-auth's `/admin/remove-user` is now blocked, because it left memberships and working API keys behind.

## 7.10.1

### Patch Changes

- [#1364](https://github.com/open-dpp/open-dpp/pull/1364) [`9dc3813`](https://github.com/open-dpp/open-dpp/commit/9dc381344e10ed73d1d156b297325a0bdd0fd1bc) Thanks [@mr42](https://github.com/mr42)! - Every passport with permalinks now has exactly one official permalink, which is published to the EU registry as its unique product identifier and shown in the passport QR code dialog. While a passport is a draft, you can choose it when creating a permalink or move it in the permalink list; from publication on it is fixed. The last permalink of a passport can no longer be deleted.

## 7.10.0

No changes in this release.

## 7.9.0

No changes in this release.

## 7.8.3

No changes in this release.

## 7.8.2

### Patch Changes

- [#1376](https://github.com/open-dpp/open-dpp/pull/1376) [`8fe12db`](https://github.com/open-dpp/open-dpp/commit/8fe12db4f75e65c96dda102d76778cd2552532a5) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@langchain/core` ^1.5.1 → ^1.5.2

- [#1376](https://github.com/open-dpp/open-dpp/pull/1376) [`8fe12db`](https://github.com/open-dpp/open-dpp/commit/8fe12db4f75e65c96dda102d76778cd2552532a5) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `jsonata` ^2.3.0 → ^2.3.1

- [#1376](https://github.com/open-dpp/open-dpp/pull/1376) [`8fe12db`](https://github.com/open-dpp/open-dpp/commit/8fe12db4f75e65c96dda102d76778cd2552532a5) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `nodemailer` ^10.6.2 → ^10.6.3

## 7.8.1

### Patch Changes

- [#1367](https://github.com/open-dpp/open-dpp/pull/1367) [`5ad04eb`](https://github.com/open-dpp/open-dpp/commit/5ad04eb6bb30ddb928ca8a8d520b9d4fbf61db96) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@rspack/core` ^2.3.4 → ^2.3.6 (dev)

- [#1369](https://github.com/open-dpp/open-dpp/pull/1369) [`e2039ea`](https://github.com/open-dpp/open-dpp/commit/e2039ea0fdf7a640143a23121ec8d38dfe04be9d) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `fork-ts-checker-webpack-plugin` ^9.2.0 → ^9.2.3 (dev)

- [#1371](https://github.com/open-dpp/open-dpp/pull/1371) [`1b63b00`](https://github.com/open-dpp/open-dpp/commit/1b63b00f403d816b5aa515e76f2b516d45a3e861) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `langchain` ^1.6.8 → ^1.6.10

## 7.8.0

No changes in this release.

## 7.7.2

### Patch Changes

- [#1356](https://github.com/open-dpp/open-dpp/pull/1356) [`07c20cf`](https://github.com/open-dpp/open-dpp/commit/07c20cf9656b83ebf94a12c080515c17f96e5340) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `nodemailer` ^10.6.1 → ^10.6.2

## 7.7.1

### Patch Changes

- [#1340](https://github.com/open-dpp/open-dpp/pull/1340) [`60e5792`](https://github.com/open-dpp/open-dpp/commit/60e57928590049880da4496789f2a0963b9c98b1) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `sharp` ^0.35.5 → ^0.35.6

- [#1344](https://github.com/open-dpp/open-dpp/pull/1344) [`a601aad`](https://github.com/open-dpp/open-dpp/commit/a601aad50f0707c6a52dd0f3495cdbf7057d25df) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@tsconfig/node-lts` ^24.0.1 → ^26.0.1 (dev)
  - @open-dpp/dto: `@tsconfig/node-lts` ^24.0.1 → ^26.0.1 (dev)
  - @open-dpp/env: `@tsconfig/node-lts` ^24.0.1 → ^26.0.1 (dev)
  - @open-dpp/exception: `@tsconfig/node-lts` ^24.0.1 → ^26.0.1 (dev)
  - @open-dpp/permission: `@tsconfig/node-lts` ^24.0.1 → ^26.0.1 (dev)
  - @open-dpp/testing: `@tsconfig/node-lts` ^24.0.1 → ^26.0.1 (dev)

- [#1345](https://github.com/open-dpp/open-dpp/pull/1345) [`5f83a1b`](https://github.com/open-dpp/open-dpp/commit/5f83a1be973df8cb0bf0b4acac15591cf1d34c88) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@types/body-parser` ^1.19.6 → ^2.2.0 (dev)

- [#1346](https://github.com/open-dpp/open-dpp/pull/1346) [`956ecf7`](https://github.com/open-dpp/open-dpp/commit/956ecf7d35b04ff04b255e3ed31748f254959bcb) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@types/jsdom` ^27.0.0 → ^30.0.0 (dev)

- [#1347](https://github.com/open-dpp/open-dpp/pull/1347) [`0c01f57`](https://github.com/open-dpp/open-dpp/commit/0c01f5730fc209b89f8b490c3216f862eb0606c5) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@types/nodemailer` ^6.4.24 → ^8.0.2 (dev)

## 7.7.0

### Minor Changes

- [#1348](https://github.com/open-dpp/open-dpp/pull/1348) [`488de6e`](https://github.com/open-dpp/open-dpp/commit/488de6e84896ec5f9d50dbe1e68802813b4b4d0c) Thanks [@mr42](https://github.com/mr42)! - Templates can be copied by one click in the templates overview

## 7.6.2

### Patch Changes

- [#1305](https://github.com/open-dpp/open-dpp/pull/1305) [`1299b65`](https://github.com/open-dpp/open-dpp/commit/1299b650c83f7f08edaf8c07046638d459447e23) Thanks [@Hentra](https://github.com/Hentra)! - Expired sessions, expired organization invitations and revoked guest accesses are now deleted from the database by TTL indexes. Accepted, rejected and canceled organization invitations are deleted at the latest when they would have expired. A one-time migration also adds indexes on the session token and user, so looking up a session no longer scans the whole collection.

## 7.6.1

### Patch Changes

- [#1315](https://github.com/open-dpp/open-dpp/pull/1315) [`a166b5a`](https://github.com/open-dpp/open-dpp/commit/a166b5a5169086f905f546ac4b7a1309a2ec2588) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/client: `@types/lodash` ^4.17.27 → ^4.17.28 (dev)
  - @open-dpp/main: `@types/lodash` ^4.17.27 → ^4.17.28 (dev)
  - @open-dpp/testing: `@types/lodash` ^4.17.27 → ^4.17.28 (dev)

## 7.6.0

## 7.5.3

### Patch Changes

- [#1279](https://github.com/open-dpp/open-dpp/pull/1279) [`9f957b1`](https://github.com/open-dpp/open-dpp/commit/9f957b13c8fef258be64f7936a8328cbe94a98fe) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@rspack/core` ^2.3.3 → ^2.3.4 (dev)

- [#1280](https://github.com/open-dpp/open-dpp/pull/1280) [`3dbe4d8`](https://github.com/open-dpp/open-dpp/commit/3dbe4d81fd376a53c926bdd48d391c56cf3ef6e0) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@types/node` ^26.6.6 → ^26.6.10 (dev)
  - @open-dpp/api-client: `@types/node` ^26.6.6 → ^26.6.10 (dev)
  - @open-dpp/dto: `@types/node` ^26.6.6 → ^26.6.10 (dev)

- [#1281](https://github.com/open-dpp/open-dpp/pull/1281) [`f222538`](https://github.com/open-dpp/open-dpp/commit/f222538ef273338ca7adb85f31d3f945543e972a) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@langchain/core` ^1.5.0 → ^1.5.1

- [#1282](https://github.com/open-dpp/open-dpp/pull/1282) [`e44f838`](https://github.com/open-dpp/open-dpp/commit/e44f83840cc0cc153559bf447b8135e6214bdbaa) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/client: `zod` ^4.6.6 → ^4.6.7
  - @open-dpp/main: `zod` ^4.6.6 → ^4.6.7
  - @open-dpp/dto: `zod` ^4.6.6 → ^4.6.7
  - @open-dpp/env: `zod` ^4.6.6 → ^4.6.7
  - @open-dpp/testing: `zod` ^4.6.6 → ^4.6.7

- [#1283](https://github.com/open-dpp/open-dpp/pull/1283) [`067c9c3`](https://github.com/open-dpp/open-dpp/commit/067c9c3cb690fd2c1d128b6bd643b94c99d9b551) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/client: `dompurify` ^3.4.18 → ^3.5.0
  - @open-dpp/main: `dompurify` ^3.4.18 → ^3.5.0

- [#1284](https://github.com/open-dpp/open-dpp/pull/1284) [`3ce2c4a`](https://github.com/open-dpp/open-dpp/commit/3ce2c4a36e4059550bd072a0a90d6286589bd3fb) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `express` ^5.2.1 → ^5.3.0

- [#1285](https://github.com/open-dpp/open-dpp/pull/1285) [`b923b14`](https://github.com/open-dpp/open-dpp/commit/b923b1490c9642a3a06e95742ab59f21b21c482d) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `langchain` ^1.4.4 → ^1.6.8

- [#1289](https://github.com/open-dpp/open-dpp/pull/1289) [`02a5b5a`](https://github.com/open-dpp/open-dpp/commit/02a5b5a88dd5cf17f4d35b6edf94fc698f7a6848) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@nestjs/common` ^12.6.0 → ^12.6.2
  - @open-dpp/main: `@nestjs/core` ^12.6.0 → ^12.6.2
  - @open-dpp/main: `@nestjs/platform-express` ^12.6.0 → ^12.6.2
  - @open-dpp/main: `@nestjs/platform-socket.io` ^12.6.0 → ^12.6.2
  - @open-dpp/main: `@nestjs/websockets` ^12.6.0 → ^12.6.2
  - @open-dpp/main: `@nestjs/testing` ^12.6.0 → ^12.6.2 (dev)
  - @open-dpp/env: `@nestjs/common` ^12.6.0 → ^12.6.2
  - @open-dpp/env: `@nestjs/core` ^12.6.0 → ^12.6.2
  - @open-dpp/exception: `@nestjs/common` ^12.6.0 → ^12.6.2
  - @open-dpp/exception: `@nestjs/core` ^12.6.0 → ^12.6.2
  - @open-dpp/exception: `@nestjs/testing` ^12.6.0 → ^12.6.2 (dev)
  - @open-dpp/testing: `@nestjs/common` ^12.6.0 → ^12.6.2
  - @open-dpp/testing: `@nestjs/core` ^12.6.0 → ^12.6.2

- [#1290](https://github.com/open-dpp/open-dpp/pull/1290) [`2007964`](https://github.com/open-dpp/open-dpp/commit/20079646e538154d5dfa6936ac90b9354176771c) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `nodemailer` ^10.2.1 → ^10.6.1

- [#1295](https://github.com/open-dpp/open-dpp/pull/1295) [`809ee9b`](https://github.com/open-dpp/open-dpp/commit/809ee9bb170ad575f356ffdacbf8ec235e7b6f16) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@types/node` ^26.6.10 → ^26.6.11 (dev)
  - @open-dpp/api-client: `@types/node` ^26.6.10 → ^26.6.11 (dev)
  - @open-dpp/dto: `@types/node` ^26.6.10 → ^26.6.11 (dev)

- [#1296](https://github.com/open-dpp/open-dpp/pull/1296) [`9472b2f`](https://github.com/open-dpp/open-dpp/commit/9472b2fd745679149dddb749f794bd431e88b888) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@nestjs/mongoose` ^12.0.1 → ^12.0.2
  - @open-dpp/testing: `@nestjs/mongoose` ^12.0.1 → ^12.0.2

- [#1297](https://github.com/open-dpp/open-dpp/pull/1297) [`aade005`](https://github.com/open-dpp/open-dpp/commit/aade005f559cf6027b644d9a91d89e4d49f2ea3b) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@nestjs/swagger` ^12.1.2 → ^12.1.3

- [#1300](https://github.com/open-dpp/open-dpp/pull/1300) [`347b15c`](https://github.com/open-dpp/open-dpp/commit/347b15c9e13f08ce801e1715f9cec66b01c15252) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@nestjs/common` ^12.6.2 → ^12.6.3
  - @open-dpp/main: `@nestjs/core` ^12.6.2 → ^12.6.3
  - @open-dpp/main: `@nestjs/platform-express` ^12.6.2 → ^12.6.3
  - @open-dpp/main: `@nestjs/platform-socket.io` ^12.6.2 → ^12.6.3
  - @open-dpp/main: `@nestjs/websockets` ^12.6.2 → ^12.6.3
  - @open-dpp/main: `@nestjs/schematics` ^12.0.16 → ^12.0.17 (dev)
  - @open-dpp/main: `@nestjs/testing` ^12.6.2 → ^12.6.3 (dev)
  - @open-dpp/env: `@nestjs/common` ^12.6.2 → ^12.6.3
  - @open-dpp/env: `@nestjs/core` ^12.6.2 → ^12.6.3
  - @open-dpp/exception: `@nestjs/common` ^12.6.2 → ^12.6.3
  - @open-dpp/exception: `@nestjs/core` ^12.6.2 → ^12.6.3
  - @open-dpp/exception: `@nestjs/testing` ^12.6.2 → ^12.6.3 (dev)
  - @open-dpp/testing: `@nestjs/common` ^12.6.2 → ^12.6.3
  - @open-dpp/testing: `@nestjs/core` ^12.6.2 → ^12.6.3

- [#1302](https://github.com/open-dpp/open-dpp/pull/1302) [`29e24a8`](https://github.com/open-dpp/open-dpp/commit/29e24a86aed4034b08170c07356999bac626d4f9) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `jsonata` ^2.2.2 → ^2.3.0

## 7.5.2

### Patch Changes

- [#1272](https://github.com/open-dpp/open-dpp/pull/1272) [`8f88a51`](https://github.com/open-dpp/open-dpp/commit/8f88a510985095addc638a9793bcaacf1f134048) Thanks [@florianBieck](https://github.com/florianBieck)! - Update `zod` to 4.6.7, which is patched against the security advisory GHSA-mrhx-c7xc-m3w5: validating an oversized array, set or map could exhaust memory. What changes for API callers:

  - **Date-times need seconds.** Request fields and query parameters that take an ISO 8601 date-time are rejected without seconds: send `2026-01-01T06:15:00Z`, not `2026-01-01T06:15Z`. This applies to `startDate` and `endDate` (listing passports and templates, the registry export, the activity history and its download, passport metrics) and to `createdAt` and `updatedAt` in an imported AAS export file. `xs:dateTime` property values are not affected: seconds stay optional there, so stored values keep loading.
  - **Unknown keys get a new message.** An unknown key in the policy limits or in `defaultComponents` of a presentation configuration is still rejected, now with `Unrecognized key: "<key>"` instead of `Invalid key in record`. The error names the object, no longer the key, as its path. Policy limits that hold unknown keys only also report `At least one policy key must be provided`.
  - GS1 data attributes keep their message, `"<key>" is not a known GS1 data-attribute AI`. Several unknown AIs now share one error on the map instead of one error each. A map with an unknown AI and an invalid value now reports both; before, the invalid value showed up only after the unknown AI was removed.
  - Length limits on text count Unicode code points instead of UTF-16 code units, so an emoji counts once, not twice.

  Update dependencies:

  - @open-dpp/client: `zod` ^4.4.3 → ^4.6.6
  - @open-dpp/main: `zod` ^4.4.3 → ^4.6.6
  - @open-dpp/dto: `zod` ^4.4.3 → ^4.6.6
  - @open-dpp/env: `zod` ^4.4.3 → ^4.6.6
  - @open-dpp/testing: `zod` ^4.4.3 → ^4.6.6

## 7.5.1

### Patch Changes

- [#1274](https://github.com/open-dpp/open-dpp/pull/1274) [`6d01e73`](https://github.com/open-dpp/open-dpp/commit/6d01e73f997745197870522e655acbe9b49537a4) Thanks [@florianBieck](https://github.com/florianBieck)! - The bulk import reads every cell of a CSV file, column names included, as the text written in the file. A cell is only unquoted and trimmed. Before, cells were interpreted and rewritten:

  - Numbers lost their form: `007` became `7`, the GTIN `04012345678901` lost its leading zero, `123456789012345678` became `123456789012345680`, `1e5` became `100000`, `50%` became `0.5` and a quoted `"1,5"` became `15`.
  - Dates became serial numbers that depended on the server's time zone: `2024-01-31` became `45322` or `45322.041666666664`.
  - `TRUE` became `true`, and a formula such as `=1+1` became an empty cell.

  One notation to check in existing files: a cell written as `="007"` arrived as `007` and now arrives as written. Write `007` instead.

  `.xlsx` files are read as before, with one exception: a date cell that the file stores as ISO text without a time zone offset (for example `2024-07-15T12:00:00`) was shifted by the server's UTC offset and now gives the same serial number on every server. A server that runs in UTC sees no difference.

  The library that reads these files changes from `xlsx` 0.18.5, the last version published under that name on npm, to `@e965/xlsx` 0.20.3, which republishes the vendor's current release. It contains the fixes for two advisories rated high that affect 0.18.5: GHSA-4r6h-8v6p-xvw6 (prototype pollution) and GHSA-5pgg-2g8v-p4x9 (regular expression denial of service).

## 7.5.0

### Minor Changes

- [#1236](https://github.com/open-dpp/open-dpp/pull/1236) [`668e1e1`](https://github.com/open-dpp/open-dpp/commit/668e1e16c6fdd3d95721de7f91c0130889cd12f4) Thanks [@florianBieck](https://github.com/florianBieck)! - The media library and the media picker load the media of the organization one page at a time: six files, newest first. Before, they loaded the info of every file the organization has. An upload shows the first page, where the new file comes first. After a delete the shown page is loaded again, and the previews of the files that stay do not request their files again. The grid has the previous/next bar of the other lists, with the number of all files.

  Breaking: `GET /media/by-organization` no longer answers a bare array with every file. It takes the query parameters `limit` (1 to 100, 100 when absent) and `cursor` and answers `{ paging_metadata: { cursor, total_count }, result }` like the other list endpoints, newest first. The api-client method `media.getMediaInfoByOrganization` takes `{ limit, cursor }` and returns that page. The api-client type `MediaInfoDto` now comes from `@open-dpp/dto` and has every field the backend returns.

  The buttons of the previous/next bar below every list have an accessible name and a tooltip. After a list loads its page again, for example when an API key was revoked, a later page that was opened before no longer repeats an entry or shows a wrong range.

## 7.4.2

## 7.4.1

### Patch Changes

- [#1263](https://github.com/open-dpp/open-dpp/pull/1263) [`ebb5c88`](https://github.com/open-dpp/open-dpp/commit/ebb5c88065974d6736876dda9430032d6f2bc482) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@nestjs/throttler` ^6.7.1 → ^6.8.0

- [#1265](https://github.com/open-dpp/open-dpp/pull/1265) [`b7723ed`](https://github.com/open-dpp/open-dpp/commit/b7723eda8996e67be57b3aa7b22126ae74cfd937) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/client: `axios` ^1.20.0 → ^1.21.1
  - @open-dpp/main: `axios` ^1.20.0 → ^1.21.1
  - @open-dpp/api-client: `axios` ^1.20.0 → ^1.21.1

## 7.4.0

### Minor Changes

- [#1259](https://github.com/open-dpp/open-dpp/pull/1259) [`cbe2287`](https://github.com/open-dpp/open-dpp/commit/cbe22870a52602914fa3d7b2ffcaa2218244cb33) Thanks [@mr42](https://github.com/mr42)! - The bulk import overview shows each config ID, which is copied on click. The template ID links to the template and opens in a new tab. All copy actions now confirm success and report failures.

## 7.3.4

### Patch Changes

- [#1253](https://github.com/open-dpp/open-dpp/pull/1253) [`e348ad3`](https://github.com/open-dpp/open-dpp/commit/e348ad36c1cbab1cdf7f11e5edfe6b7a9d3a4310) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@langchain/core` ^1.1.48 → ^1.5.0

- [#1254](https://github.com/open-dpp/open-dpp/pull/1254) [`d05937a`](https://github.com/open-dpp/open-dpp/commit/d05937abf20b60976fc77a1a5cdfa7158fbced8b) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@nestjs/swagger` ^12.0.5 → ^12.1.2

## 7.3.3

### Patch Changes

- [#1244](https://github.com/open-dpp/open-dpp/pull/1244) [`573bb13`](https://github.com/open-dpp/open-dpp/commit/573bb1388b6ebb4c9db0925f2e8d40498c06ce23) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `mongodb-memory-server` ^11.3.0 → ^11.4.0 (dev)

## 7.3.2

### Patch Changes

- [#1243](https://github.com/open-dpp/open-dpp/pull/1243) [`e9128ea`](https://github.com/open-dpp/open-dpp/commit/e9128eacbb75e11b3cd24829c3a27ae39537a1ac) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `fork-ts-checker-webpack-plugin` ^9.1.0 → ^9.2.0 (dev)

## 7.3.1

## 7.3.0

### Minor Changes

- [#1154](https://github.com/open-dpp/open-dpp/pull/1154) [`dce00c0`](https://github.com/open-dpp/open-dpp/commit/dce00c037c6ce5089cd1013cb15133d87d0e3588) Thanks [@florianBieck](https://github.com/florianBieck)! - The media upload API accepts SVG images and detects every file's type from its content instead of the client's MIME type. SVGs stay vector images: scripts, event handlers and references to other files are removed on upload, and SVG downloads carry a sandboxing Content-Security-Policy. Photos are stored upright, and all image metadata, the GPS position included, is removed. HEIC uploads, which could never be decoded, and other unsupported or broken files are now rejected with a 400 instead of failing with a 500.

  The media library and the media picker now offer WebP and SVG files in the file dialog. When a file is rejected because its type is not supported, it is invalid or it is larger than 15 MB, both say so instead of showing a generic error, and the media picker shows its messages in the selected language. An SVG that only defines a `viewBox` is shown at the size of its container in previews, the product image gallery and the branding logo, and at the size of the screen in the full-screen view of an image.

  After the product images of a passport or template are saved, the gallery in the editor shows the saved images, whichever image it was on. Before, it kept the old images or stayed empty when it was not on its first image.

## 7.2.0

### Minor Changes

- [#1186](https://github.com/open-dpp/open-dpp/pull/1186) [`e56c9f3`](https://github.com/open-dpp/open-dpp/commit/e56c9f329e9e6d698937e2b3186b136a4b78fe0d) Thanks [@Hentra](https://github.com/Hentra)! - Allow creating organizations with an API key or an OAuth/OIDC access token, not only with a Better Auth browser session. The authenticated user becomes the owner of the new organization.

### Patch Changes

- [#1220](https://github.com/open-dpp/open-dpp/pull/1220) [`d42c4f9`](https://github.com/open-dpp/open-dpp/commit/d42c4f9b1417f86b9aeab80c08ffc87cd2a6982a) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `mjml` ^5.0.0 → ^5.4.1

- [#1224](https://github.com/open-dpp/open-dpp/pull/1224) [`ab5f0ee`](https://github.com/open-dpp/open-dpp/commit/ab5f0eef744337e579525879cba6aea3237e9a2e) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@nestjs/common` ^12.5.1 → ^12.6.0
  - @open-dpp/main: `@nestjs/core` ^12.5.1 → ^12.6.0
  - @open-dpp/main: `@nestjs/platform-express` ^12.5.1 → ^12.6.0
  - @open-dpp/main: `@nestjs/platform-socket.io` ^12.5.1 → ^12.6.0
  - @open-dpp/main: `@nestjs/websockets` ^12.5.1 → ^12.6.0
  - @open-dpp/main: `@nestjs/cli` ^12.0.13 → ^12.0.15 (dev)
  - @open-dpp/main: `@nestjs/schematics` ^12.0.13 → ^12.0.16 (dev)
  - @open-dpp/main: `@nestjs/testing` ^12.5.1 → ^12.6.0 (dev)
  - @open-dpp/env: `@nestjs/common` ^12.5.1 → ^12.6.0
  - @open-dpp/env: `@nestjs/core` ^12.5.1 → ^12.6.0
  - @open-dpp/exception: `@nestjs/common` ^12.5.1 → ^12.6.0
  - @open-dpp/exception: `@nestjs/core` ^12.5.1 → ^12.6.0
  - @open-dpp/exception: `@nestjs/testing` ^12.5.1 → ^12.6.0 (dev)
  - @open-dpp/testing: `@nestjs/common` ^12.5.1 → ^12.6.0
  - @open-dpp/testing: `@nestjs/core` ^12.5.1 → ^12.6.0

- [#864](https://github.com/open-dpp/open-dpp/pull/864) [`4734957`](https://github.com/open-dpp/open-dpp/commit/47349579671df44692402b0e504ed27ce544470b) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `cpx` ^1.5.0 → (removed)
  - @open-dpp/main: `cpx2` (added) → ^2.0.0

## 7.1.2

### Patch Changes

- [#1218](https://github.com/open-dpp/open-dpp/pull/1218) [`8194e5e`](https://github.com/open-dpp/open-dpp/commit/8194e5e776e02531fd26ff10ed73bcfc7aa3fee0) Thanks [@florianBieck](https://github.com/florianBieck)! - Prepare email rendering for the `mjml` 5 security update ([#814](https://github.com/open-dpp/open-dpp/issues/814)). The email service now renders emails correctly on `mjml` 4 and on `mjml` 5. The emails this release sends are unchanged.

- [#814](https://github.com/open-dpp/open-dpp/pull/814) [`9f55d41`](https://github.com/open-dpp/open-dpp/commit/9f55d414e36345c00d90745ffd1a9d9759828e0c) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `mjml` ^4.18.0 → ^5.0.0

## 7.1.1

### Patch Changes

- [#1209](https://github.com/open-dpp/open-dpp/pull/1209) [`a184245`](https://github.com/open-dpp/open-dpp/commit/a184245c531825b22cd034e10517e1e4a53e38f8) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@nestjs/axios` ^12.0.1 → ^12.0.2

- [#1210](https://github.com/open-dpp/open-dpp/pull/1210) [`1a8b884`](https://github.com/open-dpp/open-dpp/commit/1a8b88418d463c8ae65c08d9a53523aca9bfba4d) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@nestjs/event-emitter` ^12.0.1 → ^12.0.3

- [#1211](https://github.com/open-dpp/open-dpp/pull/1211) [`11aae6b`](https://github.com/open-dpp/open-dpp/commit/11aae6b0e2731f3390bafcf520b4f94c85e79dbe) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@nestjs/mongoose` ^12.0.0 → ^12.0.1
  - @open-dpp/testing: `@nestjs/mongoose` ^12.0.0 → ^12.0.1

- [#1213](https://github.com/open-dpp/open-dpp/pull/1213) [`76c25c6`](https://github.com/open-dpp/open-dpp/commit/76c25c67f24927b6eadec7924d46986f210f2c5f) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `semver` ^7.8.5 → ^7.8.6

## 7.1.0

### Minor Changes

- [#1158](https://github.com/open-dpp/open-dpp/pull/1158) [`2bb9f5c`](https://github.com/open-dpp/open-dpp/commit/2bb9f5c6cc5d6f4a8a3e9805e4609eb1ff642000) Thanks [@Hentra](https://github.com/Hentra)! - Operators can link their privacy policy, terms of service and imprint through `OPEN_DPP_LEGAL_PRIVACY_POLICY_URL`, `OPEN_DPP_LEGAL_TERMS_OF_SERVICE_URL` and `OPEN_DPP_LEGAL_IMPRINT_URL`. The links show in a footer in the app sidebar, on the presentation view and on every sign-in and sign-up page, and `GET /instance-settings/public` returns them as `legalLinks` to everyone. While terms or a privacy policy are linked, sign-up requires a consent checkbox; the server rejects a sign-up without `termsAccepted: true` and records `termsAcceptedAt` on the user. Users created by an admin are not asked.

## 7.0.1

### Patch Changes

- [#1194](https://github.com/open-dpp/open-dpp/pull/1194) [`04de404`](https://github.com/open-dpp/open-dpp/commit/04de4046fe49091bb938f18c24d364b6398548c9) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@nestjs/common` ^12.5.0 → ^12.5.1
  - @open-dpp/main: `@nestjs/core` ^12.5.0 → ^12.5.1
  - @open-dpp/main: `@nestjs/platform-express` ^12.5.0 → ^12.5.1
  - @open-dpp/main: `@nestjs/platform-socket.io` ^12.5.0 → ^12.5.1
  - @open-dpp/main: `@nestjs/websockets` ^12.5.0 → ^12.5.1
  - @open-dpp/main: `@nestjs/cli` ^12.0.12 → ^12.0.13 (dev)
  - @open-dpp/main: `@nestjs/testing` ^12.5.0 → ^12.5.1 (dev)
  - @open-dpp/env: `@nestjs/common` ^12.5.0 → ^12.5.1
  - @open-dpp/env: `@nestjs/core` ^12.5.0 → ^12.5.1
  - @open-dpp/exception: `@nestjs/common` ^12.5.0 → ^12.5.1
  - @open-dpp/exception: `@nestjs/core` ^12.5.0 → ^12.5.1
  - @open-dpp/exception: `@nestjs/testing` ^12.5.0 → ^12.5.1 (dev)
  - @open-dpp/testing: `@nestjs/common` ^12.5.0 → ^12.5.1
  - @open-dpp/testing: `@nestjs/core` ^12.5.0 → ^12.5.1

- [#1202](https://github.com/open-dpp/open-dpp/pull/1202) [`41b1416`](https://github.com/open-dpp/open-dpp/commit/41b141616f1d49edc62ff957ab07192fd7dbdb76) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@rspack/core` ^2.3.2 → ^2.3.3 (dev)

## 7.0.0

### Major Changes

- [#1192](https://github.com/open-dpp/open-dpp/pull/1192) [`fb90dc4`](https://github.com/open-dpp/open-dpp/commit/fb90dc4a259fb5bd653a6a60e3b7ca56b27e8280) Thanks [@mr42](https://github.com/mr42)! - - A template that is no longer a draft is read-only. A passport created from a published template after this change only allows overwriting data values (table rows can still be added and deleted). Existing passports keep their stored `Full` editing mode. Passports from draft templates or without a template stay fully editable.
  - The last remaining row of a table (its header row) cannot be deleted; deleting a row while others remain is allowed, and the next row becomes the header. Rows cannot be added to a table without columns.
  - Breaking: removed `PUT /templates/:id/passport-editing-mode` and `PUT /passports/:id/editing-mode`, the related DTOs and the api-client methods `setEditingMode` / `setPassportEditingMode`. The template field `passportEditingMode` is replaced by the derived `editingMode`.
  - Client: published templates open in a read-only editor, restricted passports hide column actions, and table rows get a "Clear row values" action.

## 6.6.2

## 6.6.1

### Patch Changes

- [#1179](https://github.com/open-dpp/open-dpp/pull/1179) [`ffbc851`](https://github.com/open-dpp/open-dpp/commit/ffbc85125b709a4603a84e7e6a2910a29615dc99) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@tsconfig/node-ts` ^23.6.4 → ^23.6.5 (dev)
  - @open-dpp/dto: `@tsconfig/node-ts` ^23.6.4 → ^23.6.5 (dev)
  - @open-dpp/env: `@tsconfig/node-ts` ^23.6.4 → ^23.6.5 (dev)
  - @open-dpp/exception: `@tsconfig/node-ts` ^23.6.4 → ^23.6.5 (dev)
  - @open-dpp/permission: `@tsconfig/node-ts` ^23.6.4 → ^23.6.5 (dev)
  - @open-dpp/testing: `@tsconfig/node-ts` ^23.6.4 → ^23.6.5 (dev)

## 6.6.0

### Minor Changes

- [#1185](https://github.com/open-dpp/open-dpp/pull/1185) [`0f33629`](https://github.com/open-dpp/open-dpp/commit/0f33629e5d528cda9f7477c89b1eea4414a10463) Thanks [@mr42](https://github.com/mr42)! - Fix tests in main and e2e

### Patch Changes

- [#1149](https://github.com/open-dpp/open-dpp/pull/1149) [`0d27e45`](https://github.com/open-dpp/open-dpp/commit/0d27e45ead4375e66fbd8e3751dcc4cc8b779eba) Thanks [@mr42](https://github.com/mr42)! - Add guest access for external verified users such as repairers. Organization owners invite a person by email and assign a guest role (Repairer, Recycler, Market Surveillance Authority, Independent Operator, Supplier). The invitation is accepted explicitly after sign-in or sign-up with the invited address. A guest is not a member: they can only read, via the presentation view of a passport, and only after the owner has granted access. A guest reads everything the public reads, plus the fields that the access rules allow for their role. Admins, owners, members and guests fall back to the rule of the public for objects without a rule of their own, so existing passports need no migration and new submodels no longer get a default rule per guest role. A guest-only field needs a Read rule for the guest role first, and then the public Read rule can be removed. A role's own rules win over the public rule, on the object and on its parents. Owners manage guests (invite, change role, revoke) in the new organization guests view, and guests are notified by email about invitations, role changes and revocations. The shared subject role hierarchy now lives in `@open-dpp/permission`.

## 6.5.5

### Patch Changes

- [#1015](https://github.com/open-dpp/open-dpp/pull/1015) [`f5a87c4`](https://github.com/open-dpp/open-dpp/commit/f5a87c4b1aa846d02795db69c585aaa8de0432ae) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@nestjs/common` ^12.3.2 → ^12.5.0
  - @open-dpp/main: `@nestjs/config` ^12.0.1 → ^12.1.1
  - @open-dpp/main: `@nestjs/core` ^12.3.2 → ^12.5.0
  - @open-dpp/main: `@nestjs/platform-express` ^12.3.2 → ^12.5.0
  - @open-dpp/main: `@nestjs/platform-socket.io` ^12.3.2 → ^12.5.0
  - @open-dpp/main: `@nestjs/websockets` ^12.3.2 → ^12.5.0
  - @open-dpp/main: `@nestjs/cli` ^12.0.11 → ^12.0.12 (dev)
  - @open-dpp/main: `@nestjs/schematics` ^12.0.12 → ^12.0.13 (dev)
  - @open-dpp/main: `@nestjs/testing` ^12.3.2 → ^12.5.0 (dev)
  - @open-dpp/env: `@nestjs/common` ^12.3.2 → ^12.5.0
  - @open-dpp/env: `@nestjs/config` ^12.0.1 → ^12.1.1
  - @open-dpp/env: `@nestjs/core` ^12.3.2 → ^12.5.0
  - @open-dpp/exception: `@nestjs/common` ^12.3.2 → ^12.5.0
  - @open-dpp/exception: `@nestjs/core` ^12.3.2 → ^12.5.0
  - @open-dpp/exception: `@nestjs/testing` ^12.3.2 → ^12.5.0 (dev)
  - @open-dpp/testing: `@nestjs/common` ^12.3.2 → ^12.5.0
  - @open-dpp/testing: `@nestjs/config` ^12.0.1 → ^12.1.1
  - @open-dpp/testing: `@nestjs/core` ^12.3.2 → ^12.5.0

## 6.5.4

## 6.5.3

## 6.5.2

## 6.5.1

## 6.5.0

## 6.4.4

## 6.4.3

### Patch Changes

- [#1161](https://github.com/open-dpp/open-dpp/pull/1161) [`0f9ebbc`](https://github.com/open-dpp/open-dpp/commit/0f9ebbc2069ff1b6eb68dbd68d7ebeb8526531bf) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@rspack/core` ^2.3.0 → ^2.3.2 (dev)

## 6.4.2

### Patch Changes

- [#1142](https://github.com/open-dpp/open-dpp/pull/1142) [`c9645c1`](https://github.com/open-dpp/open-dpp/commit/c9645c19192819d953bf1b70d09d973544110789) Thanks [@florianBieck](https://github.com/florianBieck)! - Build the project with TypeScript 6.0 instead of 5.9. TypeScript only type-checks here, so the Docker image, the web client and the published `@open-dpp/dto` and `@open-dpp/api-client` packages contain the same code as before, and nothing changes for projects that use the two packages. When you build from source, `pnpm install` installs TypeScript 6.0.3. The backend now type-checks in strict mode, so a `catch` variable is `unknown` until the code narrows it.

## 6.4.1

### Patch Changes

- [#1141](https://github.com/open-dpp/open-dpp/pull/1141) [`a71f2bb`](https://github.com/open-dpp/open-dpp/commit/a71f2bb83caab7b471f20cbbf73ae3cd7584eacc) Thanks [@florianBieck](https://github.com/florianBieck)! - The backend now ships as a single ES module bundle (`dist/main.js`, built with Rspack) instead of one CommonJS file per source file. The container image sets `NODE_OPTIONS=--enable-source-maps`, so stack traces in the logs point to TypeScript source lines. If you override `NODE_OPTIONS` for the container, add `--enable-source-maps` to keep that.

## 6.4.0

### Minor Changes

- [#1130](https://github.com/open-dpp/open-dpp/pull/1130) [`6e81265`](https://github.com/open-dpp/open-dpp/commit/6e81265cb02deaef5f3279b971e8e57a80f2095e) Thanks [@florianBieck](https://github.com/florianBieck)! - Members can download the Carrier Export of a permalink as SVG (sized in mm) or PNG (at a chosen DPI) from `GET /permalinks/:id/carrier`, with a four-module quiet zone, a module size and an error-correction level. The api-client gains `permalinks.getCarrierExport`, and the back office shows and downloads the server-rendered Data Carrier instead of drawing its own.

## 6.3.6

### Patch Changes

- [#1140](https://github.com/open-dpp/open-dpp/pull/1140) [`1092700`](https://github.com/open-dpp/open-dpp/commit/1092700256473751b4950e42f0e999e156eecb68) Thanks [@florianBieck](https://github.com/florianBieck)! - Upgrade the backend to NestJS 12. Two things operators may notice:

  - With `OPEN_DPP_LOG_FORMAT=json`, a log call that passes an object or an error now writes one record instead of two: the object goes into a `params` field, the error into an `error` field with `name`, `message` and `stack`.
  - A non-`GET` request to an unknown path outside `/api` (for example `POST /does-not-exist`) now gets the Express HTML 404 page instead of a JSON 404 body. Responses under `/api` and `GET` requests are unchanged.

## 6.3.5

### Patch Changes

- [#1134](https://github.com/open-dpp/open-dpp/pull/1134) [`0ce294e`](https://github.com/open-dpp/open-dpp/commit/0ce294e9dcbfef4eb419c3100aea91424bbb7710) Thanks [@florianBieck](https://github.com/florianBieck)! - Upgrade the container's Node.js runtime from 24.22.1 to 26.13.0 LTS. Node 24 entered maintenance on 2026-10-20, and Node 26 is the active LTS line, supported until 2029-04-30. Building from source now requires Node.js 26.13.0 or later: `pnpm install` stops with an error on older versions.

- Updated dependencies []:
  - @open-dpp/api-client@6.3.5
  - @open-dpp/dto@6.3.5
  - @open-dpp/env@6.3.5
  - @open-dpp/exception@6.3.5
  - @open-dpp/permission@6.3.5

## 6.3.4

### Patch Changes

- [#1108](https://github.com/open-dpp/open-dpp/pull/1108) [`f6f684e`](https://github.com/open-dpp/open-dpp/commit/f6f684ec12181df529a8f0aada265b21cb2cb7fe) Thanks [@Hentra](https://github.com/Hentra)! - A button to manage usage appears on the usage page when `OPEN_DPP_USAGE_MANAGEMENT_URL` is set. A `{organizationId}` placeholder in the URL is replaced with the current organization's ID.

- Updated dependencies [[`f6f684e`](https://github.com/open-dpp/open-dpp/commit/f6f684ec12181df529a8f0aada265b21cb2cb7fe)]:
  - @open-dpp/env@6.3.4
  - @open-dpp/dto@6.3.4
  - @open-dpp/api-client@6.3.4
  - @open-dpp/exception@6.3.4
  - @open-dpp/permission@6.3.4

## 6.3.3

### Patch Changes

- Updated dependencies [[`23201ff`](https://github.com/open-dpp/open-dpp/commit/23201ffe3c041ecdc24e1fa28bb6805614a66c05)]:
  - @open-dpp/api-client@6.3.3
  - @open-dpp/dto@6.3.3
  - @open-dpp/env@6.3.3
  - @open-dpp/exception@6.3.3
  - @open-dpp/permission@6.3.3

## 6.3.2

### Patch Changes

- [#1076](https://github.com/open-dpp/open-dpp/pull/1076) [`6707a40`](https://github.com/open-dpp/open-dpp/commit/6707a403bfd9ff5b6c91bb3357748f815e759c64) Thanks [@Hentra](https://github.com/Hentra)! - Log every request, including frontend page visits and `/gs1` resolver hits, with a correlation id that is returned in the `x-correlation-id` response header. A caller-supplied `x-correlation-id` is reused when it is a plain token of up to 128 characters; otherwise a new one is generated. Request logs record the path without the query string, so tokens in links such as `/password-reset?token=…` stay out of the logs.

  Two new settings: `OPEN_DPP_LOG_LEVEL` sets the most verbose level that is printed (default `debug`, which hides `verbose` output printed before), and `OPEN_DPP_TRUST_PROXY` sets Express's `trust proxy` so the real client IP is logged and used for rate limiting behind a reverse proxy. Invalid `OPEN_DPP_TRUST_PROXY` values are rejected at startup.

- Updated dependencies [[`6707a40`](https://github.com/open-dpp/open-dpp/commit/6707a403bfd9ff5b6c91bb3357748f815e759c64)]:
  - @open-dpp/env@6.3.2
  - @open-dpp/api-client@6.3.2
  - @open-dpp/dto@6.3.2
  - @open-dpp/exception@6.3.2
  - @open-dpp/permission@6.3.2

## 6.3.1

### Patch Changes

- [#1102](https://github.com/open-dpp/open-dpp/pull/1102) [`8e2596f`](https://github.com/open-dpp/open-dpp/commit/8e2596f7605fcf0e18ce3bbc503ff303840cb935) Thanks [@Hentra](https://github.com/Hentra)! - Show last time a user logged in in the admin overview

- Updated dependencies []:
  - @open-dpp/api-client@6.3.1
  - @open-dpp/dto@6.3.1
  - @open-dpp/env@6.3.1
  - @open-dpp/exception@6.3.1
  - @open-dpp/permission@6.3.1

## 6.3.0

### Minor Changes

- [#1071](https://github.com/open-dpp/open-dpp/pull/1071) [`aa82258`](https://github.com/open-dpp/open-dpp/commit/aa822584c6f463d15b6a4d1a0c07ccdfc901a334) Thanks [@Hentra](https://github.com/Hentra)! - Create a migration process on startup

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@6.3.0
  - @open-dpp/dto@6.3.0
  - @open-dpp/env@6.3.0
  - @open-dpp/exception@6.3.0
  - @open-dpp/permission@6.3.0

## 6.2.4

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@6.2.4
  - @open-dpp/dto@6.2.4
  - @open-dpp/env@6.2.4
  - @open-dpp/exception@6.2.4
  - @open-dpp/permission@6.2.4

## 6.2.3

### Patch Changes

- [#1090](https://github.com/open-dpp/open-dpp/pull/1090) [`d1b182f`](https://github.com/open-dpp/open-dpp/commit/d1b182fb7c292999bd3b85b2db5500dfa0f49f9e) Thanks [@florianBieck](https://github.com/florianBieck)! - Upgrade the container's Node.js runtime from 25.9.0 (end-of-life, no fix) to 24.22.1 LTS to patch CVE-2026-111497, an out-of-bounds write in Node's bundled Brotli decoder reachable via `Content-Encoding: br` request bodies and Brotli-encoded `fetch()` responses.

  The production container now runs as the unprivileged `node` user (uid 1000) instead of root.

- Updated dependencies []:
  - @open-dpp/api-client@6.2.3
  - @open-dpp/dto@6.2.3
  - @open-dpp/env@6.2.3
  - @open-dpp/exception@6.2.3
  - @open-dpp/permission@6.2.3

## 6.2.2

### Patch Changes

- [#1078](https://github.com/open-dpp/open-dpp/pull/1078) [`28ebc44`](https://github.com/open-dpp/open-dpp/commit/28ebc44e713c24307975078495c7d813a365c2b3) Thanks [@Hentra](https://github.com/Hentra)! - Remove loopback MCP Server

- Updated dependencies []:
  - @open-dpp/api-client@6.2.2
  - @open-dpp/dto@6.2.2
  - @open-dpp/env@6.2.2
  - @open-dpp/exception@6.2.2
  - @open-dpp/permission@6.2.2

## 6.2.1

### Patch Changes

- [#1019](https://github.com/open-dpp/open-dpp/pull/1019) [`7ad9670`](https://github.com/open-dpp/open-dpp/commit/7ad9670cf7eefa079fef8afbc9fa44e118e14a83) Thanks [@mr42](https://github.com/mr42)! - Published passports can be exported to upload them to the EU registry.

- Updated dependencies [[`7ad9670`](https://github.com/open-dpp/open-dpp/commit/7ad9670cf7eefa079fef8afbc9fa44e118e14a83)]:
  - @open-dpp/api-client@6.2.1
  - @open-dpp/dto@6.2.1
  - @open-dpp/env@6.2.1
  - @open-dpp/exception@6.2.1
  - @open-dpp/permission@6.2.1

## 6.2.0

### Minor Changes

- [#1017](https://github.com/open-dpp/open-dpp/pull/1017) [`f4c6f7c`](https://github.com/open-dpp/open-dpp/commit/f4c6f7cd1d3e50dc1376a88d14818dee768ecc33) Thanks [@mr42](https://github.com/mr42)! - Templates and passports can be filterd by multiple status and by date range. In addition, passports can also be filtered by template. Further ui improvements for passport creation dialog for long template names.

### Patch Changes

- Updated dependencies [[`f4c6f7c`](https://github.com/open-dpp/open-dpp/commit/f4c6f7cd1d3e50dc1376a88d14818dee768ecc33)]:
  - @open-dpp/api-client@6.2.0
  - @open-dpp/permission@6.2.0
  - @open-dpp/exception@6.2.0
  - @open-dpp/dto@6.2.0
  - @open-dpp/env@6.2.0

## 6.1.4

### Patch Changes

- [#904](https://github.com/open-dpp/open-dpp/pull/904) [`71c16fc`](https://github.com/open-dpp/open-dpp/commit/71c16fc23c4ccf7f9b82d14e822ed6fbd71fac36) Thanks [@mr42](https://github.com/mr42)! - In the template editor a user can restrict editing of derived passports to data only. Meaning, the structure, layout and security rules of a passport created from a template with restriction enabled cannot be modified. Only the data values of such a passport can be modified.

- Updated dependencies [[`71c16fc`](https://github.com/open-dpp/open-dpp/commit/71c16fc23c4ccf7f9b82d14e822ed6fbd71fac36)]:
  - @open-dpp/api-client@6.1.4
  - @open-dpp/dto@6.1.4
  - @open-dpp/env@6.1.4
  - @open-dpp/exception@6.1.4
  - @open-dpp/permission@6.1.4

## 6.1.3

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@6.1.3
  - @open-dpp/dto@6.1.3
  - @open-dpp/env@6.1.3
  - @open-dpp/exception@6.1.3
  - @open-dpp/permission@6.1.3

## 6.1.2

### Patch Changes

- [#976](https://github.com/open-dpp/open-dpp/pull/976) [`d1dc6c7`](https://github.com/open-dpp/open-dpp/commit/d1dc6c7116f5eb999a730a41d662c5d6368a62ce) Thanks [@mr42](https://github.com/mr42)! - Official templates are imported into an organization automatically when it's created, and can be re-imported at any time via "Import official templates" on the templates. The Github repository where the official templates are loaded from is configurable via environment variable.

- Updated dependencies [[`d1dc6c7`](https://github.com/open-dpp/open-dpp/commit/d1dc6c7116f5eb999a730a41d662c5d6368a62ce)]:
  - @open-dpp/api-client@6.1.2
  - @open-dpp/dto@6.1.2
  - @open-dpp/env@6.1.2
  - @open-dpp/exception@6.1.2
  - @open-dpp/permission@6.1.2

## 6.1.1

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@6.1.1
  - @open-dpp/dto@6.1.1
  - @open-dpp/env@6.1.1
  - @open-dpp/exception@6.1.1
  - @open-dpp/permission@6.1.1

## 6.1.0

### Minor Changes

- [#967](https://github.com/open-dpp/open-dpp/pull/967) [`a7a6759`](https://github.com/open-dpp/open-dpp/commit/a7a675966ff4aae683a178cf5a7ab8f8e759823b) Thanks [@florianBieck](https://github.com/florianBieck)! - Optional OAuth Provider: open-dpp can act as an OpenID Connect provider for one operator-configured Trusted Client (for example a landing page), off by default.

  - `OPEN_DPP_OAUTH_PROVIDER_ENABLED` plus `OPEN_DPP_OAUTH_PROVIDER_CLIENT_ID`, `_CLIENT_SECRET`, `_REDIRECT_URIS` and optional `_CLIENT_NAME` configure it; the client variables are validated only while the provider is enabled. The Trusted Client is written on every startup; a failed write stops the startup.
  - The Trusted Client signs Users in through `{origin}/api/v2/auth` and calls the API on their behalf with a 15-minute JWT access token carrying `open-dpp:api`; refresh tokens last 7 days, sliding.
  - The sign-in and sign-up pages continue a pending authorization; the sign-up page does so through the new `POST /api/v2/oauth-provider/continue` (`apiClient.dpp.oauthProvider.continueAuthorization`).
  - Users created without a display name get one (first and last name, or `User`), and `GET /organizations/member` reads memberships from the database.

  See `docs/guides/production-setup.md#oauth-provider`.

### Patch Changes

- Updated dependencies [[`a7a6759`](https://github.com/open-dpp/open-dpp/commit/a7a675966ff4aae683a178cf5a7ab8f8e759823b)]:
  - @open-dpp/dto@6.1.0
  - @open-dpp/api-client@6.1.0
  - @open-dpp/env@6.1.0
  - @open-dpp/exception@6.1.0
  - @open-dpp/permission@6.1.0

## 6.0.0

### Minor Changes

- [#876](https://github.com/open-dpp/open-dpp/pull/876) [`38a9a4c`](https://github.com/open-dpp/open-dpp/commit/38a9a4c0e5949e516222ca0937822ffd4402bf20) Thanks [@florianBieck](https://github.com/florianBieck)! - Organization slugs are an internal detail equal to the organization id, so organization names no longer need to be unique.

  - `POST /organizations` accepts `{ name }` only and validates it (non-empty after trimming). A `slug` in the body is ignored; `logo` and `metadata` are no longer part of the create type (they were never forwarded).
  - `OrganizationDto` is now a zod schema in `@open-dpp/dto` (re-exported by `@open-dpp/api-client`): `slug` is removed, the never-sent `updatedAt` is gone, and `createdAt` is an ISO string instead of `Date`.
  - Organization responses no longer include the always-empty `members` array.
  - Existing organizations are backfilled to `slug = id` on every startup.
  - The raw better-auth routes `/organization/update` and `/organization/check-slug` return 403, like `/organization/create` already did.

### Patch Changes

- Updated dependencies [[`38a9a4c`](https://github.com/open-dpp/open-dpp/commit/38a9a4c0e5949e516222ca0937822ffd4402bf20)]:
  - @open-dpp/dto@6.0.0
  - @open-dpp/api-client@6.0.0
  - @open-dpp/env@6.0.0
  - @open-dpp/exception@6.0.0
  - @open-dpp/permission@6.0.0

## 5.3.0

### Minor Changes

- [#874](https://github.com/open-dpp/open-dpp/pull/874) [`25a9970`](https://github.com/open-dpp/open-dpp/commit/25a99705d67373428f31a4303c314e0c6e6beed1) Thanks [@florianBieck](https://github.com/florianBieck)! - The development and example compose stacks now run [RustFS](https://rustfs.com) instead of MinIO for S3-compatible object storage (MinIO's community images and repositories were archived in 2025). The `minio` and `minio-init` services are replaced by `rustfs` (server, S3 API on 9000, console on 9001) and `rustfs-init` (`rustfs/rc`, creates both buckets with object versioning; no public-read policy any more, nothing reads the buckets anonymously). The application itself is unchanged: it still talks plain S3 through the same `OPEN_DPP_S3_*` variables, and any S3-compatible store keeps working.

  Existing example-stack deployments (`docker-compose.yml`) have to update `.env`: set `OPEN_DPP_S3_ENDPOINT="rustfs"` and pick new `OPEN_DPP_S3_ACCESS_KEY` / `OPEN_DPP_S3_SECRET_KEY` values (`./scripts/setup.sh` generates the secret for fresh installs). Objects stored in the old `minio_data` volume are not migrated automatically; copy them into the new store (for example with `rc mirror` or `aws s3 sync`) before removing the MinIO container.

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@5.3.0
  - @open-dpp/dto@5.3.0
  - @open-dpp/env@5.3.0
  - @open-dpp/exception@5.3.0
  - @open-dpp/permission@5.3.0

## 5.2.0

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@5.2.0
  - @open-dpp/dto@5.2.0
  - @open-dpp/env@5.2.0
  - @open-dpp/exception@5.2.0
  - @open-dpp/permission@5.2.0

## 5.1.0

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@5.1.0
  - @open-dpp/dto@5.1.0
  - @open-dpp/env@5.1.0
  - @open-dpp/exception@5.1.0
  - @open-dpp/permission@5.1.0

## 5.0.0

### Major Changes

- [#714](https://github.com/open-dpp/open-dpp/pull/714) [`66b6537`](https://github.com/open-dpp/open-dpp/commit/66b65379357517e67e4266c003f67ccf73274eb7) Thanks [@florianBieck](https://github.com/florianBieck)! - BREAKING: `OPEN_DPP_CLAMAV_PORT` was removed — put the port into `OPEN_DPP_CLAMAV_URL` (e.g. `http://clamav-rest:9000`). Existing deployments must update their `.env`, otherwise scans target the wrong port and every upload is rejected.

  `OPEN_DPP_CLAMAV_URL` is now optional: unset (or empty) disables virus scanning — uploads are accepted unscanned and a warning is logged at startup. The `clamav-rest` service was removed from the example and development compose files; see the Production setup guide (`docs/guides/production-setup.md`) to add it back.

### Patch Changes

- Updated dependencies [[`66b6537`](https://github.com/open-dpp/open-dpp/commit/66b65379357517e67e4266c003f67ccf73274eb7)]:
  - @open-dpp/env@5.0.0
  - @open-dpp/api-client@5.0.0
  - @open-dpp/dto@5.0.0
  - @open-dpp/exception@5.0.0
  - @open-dpp/permission@5.0.0

## 4.0.1

### Patch Changes

- [#725](https://github.com/open-dpp/open-dpp/pull/725) [`5f4fb21`](https://github.com/open-dpp/open-dpp/commit/5f4fb215013e05dd129217a71ed457296bd82d25) Thanks [@mr42](https://github.com/mr42)! - In the passport and template editors, sections, subsections, and data fields can be moved.

- Updated dependencies [[`5f4fb21`](https://github.com/open-dpp/open-dpp/commit/5f4fb215013e05dd129217a71ed457296bd82d25)]:
  - @open-dpp/api-client@4.0.1
  - @open-dpp/exception@4.0.1
  - @open-dpp/dto@4.0.1
  - @open-dpp/env@4.0.1
  - @open-dpp/permission@4.0.1

## 4.0.0

### Major Changes

- [#716](https://github.com/open-dpp/open-dpp/pull/716) [`e3a23b6`](https://github.com/open-dpp/open-dpp/commit/e3a23b6804ff11fb57fd3471aec790185ef03ae6) Thanks [@Hentra](https://github.com/Hentra)! - Simplified installation with breaking configuration changes.

  The Ollama AI provider was removed; Mistral (`codestral-latest`) is now the only supported provider. `OPEN_DPP_OLLAMA_URL` was dropped from the env schema and the `ollama` value was removed from the `AiProvider` enum in the API client. Existing AI configurations using Ollama must be migrated to Mistral (set `OPEN_DPP_MISTRAL_API_KEY`).

  MongoDB configuration now accepts either a connection URI or individual connection settings: provide `OPEN_DPP_MONGODB_URI`, or all of `OPEN_DPP_MONGODB_HOST`, `OPEN_DPP_MONGODB_PORT`, `OPEN_DPP_MONGODB_USER` and `OPEN_DPP_MONGODB_PASSWORD`. Host/port setups without credentials no longer pass validation. `OPEN_DPP_MONGODB_USER`, `OPEN_DPP_MONGODB_PASSWORD` and `OPEN_DPP_MONGODB_DATABASE` are optional when using a URI; `OPEN_DPP_MONGODB_DATABASE` defaults to `management`.

  The example deployment was simplified (MongoDB single-node replica set with Mailpit for local development) and a new production setup guide covers MongoDB, SMTP and S3-compatible storage.

### Patch Changes

- Updated dependencies [[`e3a23b6`](https://github.com/open-dpp/open-dpp/commit/e3a23b6804ff11fb57fd3471aec790185ef03ae6)]:
  - @open-dpp/env@4.0.0
  - @open-dpp/api-client@4.0.0
  - @open-dpp/dto@4.0.0
  - @open-dpp/exception@4.0.0
  - @open-dpp/permission@4.0.0

## 3.6.0

### Minor Changes

- [#722](https://github.com/open-dpp/open-dpp/pull/722) [`3720c86`](https://github.com/open-dpp/open-dpp/commit/3720c8615cf26e57492525cc2b7a7e090990efb7) Thanks [@florianBieck](https://github.com/florianBieck)! - API Keys are now manageable

### Patch Changes

- Updated dependencies [[`3720c86`](https://github.com/open-dpp/open-dpp/commit/3720c8615cf26e57492525cc2b7a7e090990efb7)]:
  - @open-dpp/api-client@3.6.0
  - @open-dpp/dto@3.6.0
  - @open-dpp/env@3.6.0
  - @open-dpp/exception@3.6.0
  - @open-dpp/permission@3.6.0

## 3.5.0

### Minor Changes

- [#707](https://github.com/open-dpp/open-dpp/pull/707) [`3372e4f`](https://github.com/open-dpp/open-dpp/commit/3372e4fed94f7217fb3a60036dd044dc8cfe483d) Thanks [@florianBieck](https://github.com/florianBieck)! - Organization owners can remove members. New `DELETE /organizations/members/:id` endpoint (owner-only, cross-organization guarded); owners and the acting user cannot be removed. Removing a member clears the organization from their sessions' active organization. The members list gains a remove button with a confirmation dialog.

### Patch Changes

- Updated dependencies [[`3372e4f`](https://github.com/open-dpp/open-dpp/commit/3372e4fed94f7217fb3a60036dd044dc8cfe483d)]:
  - @open-dpp/api-client@3.5.0
  - @open-dpp/dto@3.5.0
  - @open-dpp/env@3.5.0
  - @open-dpp/exception@3.5.0
  - @open-dpp/permission@3.5.0

## 3.4.0

### Minor Changes

- [#718](https://github.com/open-dpp/open-dpp/pull/718) [`a521075`](https://github.com/open-dpp/open-dpp/commit/a521075a41d17700c7bbf8ce82df35a8e24c6e7d) Thanks [@mr42](https://github.com/mr42)! - Fix bug within bulk import. Show passport id in bulk import run overview also if the processed row could be imported.

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@3.4.0
  - @open-dpp/dto@3.4.0
  - @open-dpp/env@3.4.0
  - @open-dpp/exception@3.4.0
  - @open-dpp/permission@3.4.0

## 3.3.0

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@3.3.0
  - @open-dpp/dto@3.3.0
  - @open-dpp/env@3.3.0
  - @open-dpp/exception@3.3.0
  - @open-dpp/permission@3.3.0

## 3.2.0

### Minor Changes

- [#671](https://github.com/open-dpp/open-dpp/pull/671) [`7b398df`](https://github.com/open-dpp/open-dpp/commit/7b398dfdc15c76e0a2bd8a4691eb6c9c09d94e5b) Thanks [@mr42](https://github.com/mr42)! - Add bulk import feature such that a REO user can create up to 1000 passports at once.

### Patch Changes

- [#700](https://github.com/open-dpp/open-dpp/pull/700) [`115b3af`](https://github.com/open-dpp/open-dpp/commit/115b3af6a71ad46bc89cf53b16393f9d0dd26a2f) Thanks [@Hentra](https://github.com/Hentra)! - Remove Headless UI components

- Updated dependencies [[`7b398df`](https://github.com/open-dpp/open-dpp/commit/7b398dfdc15c76e0a2bd8a4691eb6c9c09d94e5b)]:
  - @open-dpp/api-client@3.2.0
  - @open-dpp/dto@3.2.0
  - @open-dpp/env@3.2.0
  - @open-dpp/exception@3.2.0
  - @open-dpp/permission@3.2.0

## 3.1.4

### Patch Changes

- [#696](https://github.com/open-dpp/open-dpp/pull/696) [`e92191f`](https://github.com/open-dpp/open-dpp/commit/e92191f74a0e6abbe78a5017f810178399264196) Thanks [@murphylan](https://github.com/murphylan)! - Report the real application version again. CI passed the primary Docker tag as `APP_VERSION`, so images built from `main` reported the branch name — the UI rendered `vmain` instead of a version. The version is now derived from the package version (with `+sha.<short-sha>` on non-release builds), the backend falls back to the `package.json` bundled in the image when `APP_VERSION` is absent, and a non-semver `APP_VERSION` is ignored with a warning instead of being shown to users.

- Updated dependencies []:
  - @open-dpp/api-client@3.1.4
  - @open-dpp/dto@3.1.4
  - @open-dpp/env@3.1.4
  - @open-dpp/exception@3.1.4
  - @open-dpp/permission@3.1.4

## 3.1.3

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@3.1.3
  - @open-dpp/dto@3.1.3
  - @open-dpp/env@3.1.3
  - @open-dpp/exception@3.1.3
  - @open-dpp/permission@3.1.3

## 3.1.2

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@3.1.2
  - @open-dpp/dto@3.1.2
  - @open-dpp/env@3.1.2
  - @open-dpp/exception@3.1.2
  - @open-dpp/permission@3.1.2

## 3.1.1

### Patch Changes

- [#689](https://github.com/open-dpp/open-dpp/pull/689) [`fc43933`](https://github.com/open-dpp/open-dpp/commit/fc4393362f0aaba2be0de3fa57d5d16fa4fd68b8) Thanks [@florianBieck](https://github.com/florianBieck)! - Passthrough optional authentication in GS1 resolver endpoints

- Updated dependencies []:
  - @open-dpp/api-client@3.1.1
  - @open-dpp/dto@3.1.1
  - @open-dpp/env@3.1.1
  - @open-dpp/exception@3.1.1
  - @open-dpp/permission@3.1.1

## 3.1.0

### Minor Changes

- [#687](https://github.com/open-dpp/open-dpp/pull/687) [`6f6154f`](https://github.com/open-dpp/open-dpp/commit/6f6154f38b07290ec19595cbbe2eeda6939aa887) Thanks [@florianBieck](https://github.com/florianBieck)! - The GS1 Digital Link resolver moves from the origin root to the `/gs1/v1/` prefix

### Patch Changes

- Updated dependencies [[`6f6154f`](https://github.com/open-dpp/open-dpp/commit/6f6154f38b07290ec19595cbbe2eeda6939aa887)]:
  - @open-dpp/dto@3.1.0
  - @open-dpp/api-client@3.1.0
  - @open-dpp/env@3.1.0
  - @open-dpp/exception@3.1.0
  - @open-dpp/permission@3.1.0

## 3.0.0

### Minor Changes

- [#615](https://github.com/open-dpp/open-dpp/pull/615) [`ff5d0a2`](https://github.com/open-dpp/open-dpp/commit/ff5d0a2a8458b8d66a4fc8a706aad4dc6001feaa) Thanks [@florianBieck](https://github.com/florianBieck)! - Passport-first permalinks: the "Create GS1 link" flow becomes "Create Permalink" and open-dpp unique product identifiers can now carry permalinks.

  - The `presentation` permalink kind is renamed to `open-dpp` (wire-level; legacy documents are migrated on read).
  - Every permalink now carries a required `passportId`; `presentationConfigurationId` and `uniqueProductIdentifierId` are both optional on the open-dpp kind — a bare passport-bound permalink is valid.
  - Strict kind matching: `gs1-link` permalinks require a GS1 identifier, `open-dpp` permalinks may bind an OPEN_DPP_UUID identifier; an open-dpp identifier may carry any number of permalinks (gs1-links stay one-per-identifier).
  - `/p/{slug ?? id}` renders the permalink's own bound presentation configuration; a null binding renders the built-in standard view (`presentationConfiguration` in the bundle is now nullable, no config is auto-consulted or seeded on the render path).
  - The GS1 resolver redirects a scanned Digital Link to the gs1-link permalink's own viewer URL — the primary-permalink concept (including `POST /permalinks/:id/primary`) is removed; the passport editor QR shows the latest-created permalink.
  - Presentation configurations are shareable across permalinks (config-unique index dropped) and re-bindable pre-freeze via `PATCH /permalinks/:id`; the last-permalink delete guard is gone (the freeze rule remains the only guard).

### Patch Changes

- Updated dependencies [[`ff5d0a2`](https://github.com/open-dpp/open-dpp/commit/ff5d0a2a8458b8d66a4fc8a706aad4dc6001feaa)]:
  - @open-dpp/dto@3.0.0
  - @open-dpp/api-client@3.0.0
  - @open-dpp/env@3.0.0
  - @open-dpp/exception@3.0.0
  - @open-dpp/permission@3.0.0

## 2.10.0

### Minor Changes

- [#621](https://github.com/open-dpp/open-dpp/pull/621) [`29e3399`](https://github.com/open-dpp/open-dpp/commit/29e3399add99e620140e2d10dd4c33e999f33756) Thanks [@Hentra](https://github.com/Hentra)! - Add 26 more languages to multilanguage description

### Patch Changes

- [#678](https://github.com/open-dpp/open-dpp/pull/678) [`43ef264`](https://github.com/open-dpp/open-dpp/commit/43ef2641d8bbc722ae7c47592f91be23d85879cb) Thanks [@florianBieck](https://github.com/florianBieck)! - Simplified email footers

- Updated dependencies [[`29e3399`](https://github.com/open-dpp/open-dpp/commit/29e3399add99e620140e2d10dd4c33e999f33756)]:
  - @open-dpp/api-client@2.10.0
  - @open-dpp/dto@2.10.0
  - @open-dpp/env@2.10.0
  - @open-dpp/exception@2.10.0
  - @open-dpp/permission@2.10.0

## 2.9.0

### Minor Changes

- [#673](https://github.com/open-dpp/open-dpp/pull/673) [`3cc4e84`](https://github.com/open-dpp/open-dpp/commit/3cc4e84841d551aa8b15bf2e5ddce08764c7cca6) Thanks [@mr42](https://github.com/mr42)! - Allow admin to resend reset or verification email. Allow users to resend verification email in their profile. Add email verification page to give user feedback about verification success/ error

- [#666](https://github.com/open-dpp/open-dpp/pull/666) [`2ace889`](https://github.com/open-dpp/open-dpp/commit/2ace8898a659bcdf8112972e2cae8d288fb1150e) Thanks [@murphylan](https://github.com/murphylan)! - Add total item count to organization-scoped paginated lists

  Passport and template list endpoints now report a `total_count` in their
  `paging_metadata`, computed with an index-backed `countDocuments` against the
  same filter used for the page. The passport and template list views surface it
  in the table footer ("Showing: 1 - 10 of 42"). The field is optional, so other
  paginated endpoints keep their existing response shape.

### Patch Changes

- Updated dependencies [[`3cc4e84`](https://github.com/open-dpp/open-dpp/commit/3cc4e84841d551aa8b15bf2e5ddce08764c7cca6), [`2ace889`](https://github.com/open-dpp/open-dpp/commit/2ace8898a659bcdf8112972e2cae8d288fb1150e)]:
  - @open-dpp/api-client@2.9.0
  - @open-dpp/dto@2.9.0
  - @open-dpp/env@2.9.0
  - @open-dpp/exception@2.9.0
  - @open-dpp/permission@2.9.0

## 2.8.0

### Minor Changes

- [#632](https://github.com/open-dpp/open-dpp/pull/632) [`b3d58fe`](https://github.com/open-dpp/open-dpp/commit/b3d58fe9ef20e14fa9abbd952e49e51789212800) Thanks [@mr42](https://github.com/mr42)! - Rename list to table. Multiple columns can be grouped. Nested tables are possible now.

### Patch Changes

- Updated dependencies [[`b3d58fe`](https://github.com/open-dpp/open-dpp/commit/b3d58fe9ef20e14fa9abbd952e49e51789212800)]:
  - @open-dpp/api-client@2.8.0
  - @open-dpp/dto@2.8.0
  - @open-dpp/env@2.8.0
  - @open-dpp/exception@2.8.0
  - @open-dpp/permission@2.8.0

## 2.7.0

### Minor Changes

- [#601](https://github.com/open-dpp/open-dpp/pull/601) [`403f74e`](https://github.com/open-dpp/open-dpp/commit/403f74ef849fe2fcb5d5fd0771783584fb801928) Thanks [@mr42](https://github.com/mr42)! - Represent links as Property with valueType AnyUri instead of using ReferenceElement. Add api versioning to REST-API.

### Patch Changes

- Updated dependencies [[`403f74e`](https://github.com/open-dpp/open-dpp/commit/403f74ef849fe2fcb5d5fd0771783584fb801928)]:
  - @open-dpp/api-client@2.7.0
  - @open-dpp/permission@2.7.0
  - @open-dpp/exception@2.7.0
  - @open-dpp/dto@2.7.0
  - @open-dpp/env@2.7.0

## 2.6.0

### Minor Changes

- [#587](https://github.com/open-dpp/open-dpp/pull/587) [`f8ec4ed`](https://github.com/open-dpp/open-dpp/commit/f8ec4ed20a0e6e9ada5eec60465293b0585c726d) Thanks [@mr42](https://github.com/mr42)! - Organization owners can change the role of a member.

### Patch Changes

- Updated dependencies [[`f8ec4ed`](https://github.com/open-dpp/open-dpp/commit/f8ec4ed20a0e6e9ada5eec60465293b0585c726d)]:
  - @open-dpp/api-client@2.6.0
  - @open-dpp/dto@2.6.0
  - @open-dpp/env@2.6.0
  - @open-dpp/exception@2.6.0
  - @open-dpp/permission@2.6.0

## 2.5.0

### Minor Changes

- [#585](https://github.com/open-dpp/open-dpp/pull/585) [`cdf8621`](https://github.com/open-dpp/open-dpp/commit/cdf8621873ca0d98abe101bcb320b8a08a34e360) Thanks [@mr42](https://github.com/mr42)! - Add support for boolean data field.

### Patch Changes

- Updated dependencies [[`cdf8621`](https://github.com/open-dpp/open-dpp/commit/cdf8621873ca0d98abe101bcb320b8a08a34e360)]:
  - @open-dpp/dto@2.5.0
  - @open-dpp/api-client@2.5.0
  - @open-dpp/env@2.5.0
  - @open-dpp/exception@2.5.0
  - @open-dpp/permission@2.5.0

## 2.4.0

### Minor Changes

- [#580](https://github.com/open-dpp/open-dpp/pull/580) [`d5f0b69`](https://github.com/open-dpp/open-dpp/commit/d5f0b69cdd15f8d13b5bfe7f9c7e66534b79d2da) Thanks [@mr42](https://github.com/mr42)! - Add activity history to passports and templates.

### Patch Changes

- Updated dependencies [[`d5f0b69`](https://github.com/open-dpp/open-dpp/commit/d5f0b69cdd15f8d13b5bfe7f9c7e66534b79d2da)]:
  - @open-dpp/api-client@2.4.0
  - @open-dpp/permission@2.4.0
  - @open-dpp/exception@2.4.0
  - @open-dpp/dto@2.4.0
  - @open-dpp/env@2.4.0

## 1.0.0

### Major Changes

- [#520](https://github.com/open-dpp/open-dpp/pull/520) [`cf7dbd0`](https://github.com/open-dpp/open-dpp/commit/cf7dbd0d01313e50d4eec39a65944d98f417ba88) Thanks [@florianBieck](https://github.com/florianBieck)! - Added granular passport UI customization capabilities and refactored presentation layer into permalink structure.

### Patch Changes

- Updated dependencies [[`cf7dbd0`](https://github.com/open-dpp/open-dpp/commit/cf7dbd0d01313e50d4eec39a65944d98f417ba88)]:
  - @open-dpp/api-client@1.0.0
  - @open-dpp/permission@1.0.0
  - @open-dpp/exception@1.0.0
  - @open-dpp/dto@1.0.0
  - @open-dpp/env@1.0.0

## 0.6.0

### Minor Changes

- [#575](https://github.com/open-dpp/open-dpp/pull/575) [`9e62648`](https://github.com/open-dpp/open-dpp/commit/9e62648707401f6d50dc54bbb1fd4f892a49dad6) Thanks [@mr42](https://github.com/mr42)! - Use swagger documentation instead of vitest open api documentation. Correct parameter syntax in open api documentation from :id to {id}.

### Patch Changes

- Updated dependencies [[`9e62648`](https://github.com/open-dpp/open-dpp/commit/9e62648707401f6d50dc54bbb1fd4f892a49dad6)]:
  - @open-dpp/api-client@0.6.0
  - @open-dpp/permission@0.6.0
  - @open-dpp/exception@0.6.0
  - @open-dpp/dto@0.6.0
  - @open-dpp/env@0.6.0

## 0.5.0

### Minor Changes

- [#572](https://github.com/open-dpp/open-dpp/pull/572) [`4d5c918`](https://github.com/open-dpp/open-dpp/commit/4d5c9182459b9d46793b88fbd6193c512a1c3b9c) Thanks [@mr42](https://github.com/mr42)! - Add endpoint to modify value of submodel.

### Patch Changes

- Updated dependencies [[`4d5c918`](https://github.com/open-dpp/open-dpp/commit/4d5c9182459b9d46793b88fbd6193c512a1c3b9c)]:
  - @open-dpp/api-client@0.5.0
  - @open-dpp/permission@0.5.0
  - @open-dpp/exception@0.5.0
  - @open-dpp/dto@0.5.0
  - @open-dpp/env@0.5.0

## 0.4.4

### Patch Changes

- [#544](https://github.com/open-dpp/open-dpp/pull/544) [`19bce7c`](https://github.com/open-dpp/open-dpp/commit/19bce7c2e336f8d4ec53eab6de48315188aaa04f) Thanks [@mr42](https://github.com/mr42)! - Add instance setting OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_ENABLED. If it is disabled only administrators are allowed to add new organizations. In addition the list of pending invitations are shown for new registered users and also within the profile view. Furthermore, the routing flow for users without organization has been corrected.

- [#564](https://github.com/open-dpp/open-dpp/pull/564) [`8b0e301`](https://github.com/open-dpp/open-dpp/commit/8b0e30179a1d874e927b94be0877212985a97b69) Thanks [@Hentra](https://github.com/Hentra)! - Change Id and id to ID in frontend

- Updated dependencies [[`19bce7c`](https://github.com/open-dpp/open-dpp/commit/19bce7c2e336f8d4ec53eab6de48315188aaa04f), [`8b0e301`](https://github.com/open-dpp/open-dpp/commit/8b0e30179a1d874e927b94be0877212985a97b69)]:
  - @open-dpp/api-client@0.4.4
  - @open-dpp/permission@0.4.4
  - @open-dpp/exception@0.4.4
  - @open-dpp/dto@0.4.4
  - @open-dpp/env@0.4.4

## 0.4.3

### Patch Changes

- [#556](https://github.com/open-dpp/open-dpp/pull/556) [`d5c6ddf`](https://github.com/open-dpp/open-dpp/commit/d5c6ddf976cf87947cacc2b59aaaf2666501d5b1) Thanks [@Hentra](https://github.com/Hentra)! - Allow deletion of media files

- Updated dependencies [[`d5c6ddf`](https://github.com/open-dpp/open-dpp/commit/d5c6ddf976cf87947cacc2b59aaaf2666501d5b1)]:
  - @open-dpp/api-client@0.4.3
  - @open-dpp/dto@0.4.3
  - @open-dpp/env@0.4.3
  - @open-dpp/exception@0.4.3
  - @open-dpp/permission@0.4.3

## 0.4.2

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@0.4.2
  - @open-dpp/dto@0.4.2
  - @open-dpp/env@0.4.2
  - @open-dpp/exception@0.4.2
  - @open-dpp/permission@0.4.2

## 0.4.1

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@0.4.1
  - @open-dpp/dto@0.4.1
  - @open-dpp/env@0.4.1
  - @open-dpp/exception@0.4.1
  - @open-dpp/permission@0.4.1

## 0.4.0

### Minor Changes

- [#513](https://github.com/open-dpp/open-dpp/pull/513) [`ca55ba0`](https://github.com/open-dpp/open-dpp/commit/ca55ba0529752cdd852ba41fcc357dfc1b27bacb) Thanks [@florianBieck](https://github.com/florianBieck)! - Updated dependencies to minor and patch versions

### Patch Changes

- Updated dependencies [[`ca55ba0`](https://github.com/open-dpp/open-dpp/commit/ca55ba0529752cdd852ba41fcc357dfc1b27bacb)]:
  - @open-dpp/api-client@0.4.0
  - @open-dpp/permission@0.4.0
  - @open-dpp/exception@0.4.0
  - @open-dpp/dto@0.4.0
  - @open-dpp/env@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@0.3.0
  - @open-dpp/dto@0.3.0
  - @open-dpp/env@0.3.0
  - @open-dpp/exception@0.3.0
  - @open-dpp/permission@0.3.0

## 0.2.2

### Patch Changes

- [#514](https://github.com/open-dpp/open-dpp/pull/514) [`5f8a7ff`](https://github.com/open-dpp/open-dpp/commit/5f8a7ff23a611237652e9bc9e01a5be97ef445d1) Thanks [@Hentra](https://github.com/Hentra)! - Add an option to set the branding color for an organization

- Updated dependencies [[`5f8a7ff`](https://github.com/open-dpp/open-dpp/commit/5f8a7ff23a611237652e9bc9e01a5be97ef445d1)]:
  - @open-dpp/api-client@0.2.2
  - @open-dpp/dto@0.2.2
  - @open-dpp/env@0.2.2
  - @open-dpp/exception@0.2.2
  - @open-dpp/permission@0.2.2

## 0.2.1

### Patch Changes

- Updated dependencies []:
  - @open-dpp/api-client@0.2.1
  - @open-dpp/dto@0.2.1
  - @open-dpp/env@0.2.1
  - @open-dpp/exception@0.2.1
  - @open-dpp/permission@0.2.1

## 0.2.0

### Minor Changes

- [#503](https://github.com/open-dpp/open-dpp/pull/503) [`40c772c`](https://github.com/open-dpp/open-dpp/commit/40c772c5015aff47c0e91c443860ae25941bd44f) Thanks [@mr42](https://github.com/mr42)! - Templates and passports have a status (Draft, Published, Archived) now.

  The following operations are possible:

  - publish (Draft -> Published)
  - archive (Draft -> Archived or Published -> Archived)
  - restore (Archived -> Published or Archived -> Draft)

  In addition, a user can delete templates/ passports with the status draft.

### Patch Changes

- Updated dependencies [[`40c772c`](https://github.com/open-dpp/open-dpp/commit/40c772c5015aff47c0e91c443860ae25941bd44f)]:
  - @open-dpp/api-client@0.2.0
  - @open-dpp/dto@0.2.0
  - @open-dpp/env@0.2.0
  - @open-dpp/exception@0.2.0
  - @open-dpp/permission@0.2.0

## 0.1.4

### Patch Changes

- [#464](https://github.com/open-dpp/open-dpp/pull/464) [`48fc474`](https://github.com/open-dpp/open-dpp/commit/48fc474a3e54a1aa0a1f0601fa9af1215dfea86c) Thanks [@florianBieck](https://github.com/florianBieck)! - Change lint and format tooling to oxlint and oxfmt.

- Updated dependencies [[`48fc474`](https://github.com/open-dpp/open-dpp/commit/48fc474a3e54a1aa0a1f0601fa9af1215dfea86c)]:
  - @open-dpp/api-client@0.1.4
  - @open-dpp/permission@0.1.4
  - @open-dpp/exception@0.1.4
  - @open-dpp/dto@0.1.4
  - @open-dpp/env@0.1.4

## 0.1.3

### Patch Changes

- [#465](https://github.com/open-dpp/open-dpp/pull/465) [`2d7f141`](https://github.com/open-dpp/open-dpp/commit/2d7f141ed7f5c2745bc171d0972b8383e83f1c87) Thanks [@florianBieck](https://github.com/florianBieck)! - Refactored DDD usage in user domain

- Updated dependencies []:
  - @open-dpp/api-client@0.1.3
  - @open-dpp/dto@0.1.3
  - @open-dpp/env@0.1.3
  - @open-dpp/exception@0.1.3
  - @open-dpp/permission@0.1.3

## 0.1.2

### Patch Changes

- [#490](https://github.com/open-dpp/open-dpp/pull/490) [`0769773`](https://github.com/open-dpp/open-dpp/commit/0769773e9b14973d02725e975f0ac0d00fdc8251) Thanks [@florianBieck](https://github.com/florianBieck)! - Added support for DateTime fields in passports and templates.

- Updated dependencies []:
  - @open-dpp/api-client@0.1.2
  - @open-dpp/dto@0.1.2
  - @open-dpp/env@0.1.2
  - @open-dpp/exception@0.1.2
  - @open-dpp/permission@0.1.2

## 0.1.1

### Patch Changes

- [#495](https://github.com/open-dpp/open-dpp/pull/495) [`69e6c29`](https://github.com/open-dpp/open-dpp/commit/69e6c2929e3a5d1a23fa85126dcf42478c28bc06) Thanks [@florianBieck](https://github.com/florianBieck)! - Implementing a status endpoint and UI changes to display a version.

- Updated dependencies [[`69e6c29`](https://github.com/open-dpp/open-dpp/commit/69e6c2929e3a5d1a23fa85126dcf42478c28bc06)]:
  - @open-dpp/api-client@0.1.1
  - @open-dpp/dto@0.1.1
  - @open-dpp/env@0.1.1
  - @open-dpp/exception@0.1.1
  - @open-dpp/permission@0.1.1
