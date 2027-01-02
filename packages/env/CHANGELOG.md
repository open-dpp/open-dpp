# @open-dpp/env

## 7.20.3

No changes in this release.

## 7.20.2

No changes in this release.

## 7.20.1

No changes in this release.

## 7.20.0

### Minor Changes

- [#1084](https://github.com/open-dpp/open-dpp/pull/1084) [`fdbf45a`](https://github.com/open-dpp/open-dpp/commit/fdbf45aa66e685f97e9cd50d409b1131668cc709) Thanks [@florianBieck](https://github.com/florianBieck)! - Mail is optional. `OPEN_DPP_MAIL_HOST` is no longer required: without it the backend starts, warns once, and writes each mail's type, recipient, subject and links to the log instead of sending, at every `OPEN_DPP_LOG_LEVEL`. `OPEN_DPP_MAIL_PORT` defaults to `587` (implicit TLS on `465`), `OPEN_DPP_MAIL_USER` / `OPEN_DPP_MAIL_PASSWORD` are optional but belong together (no `AUTH` when both are unset), and `OPEN_DPP_MAIL_SENDER_ADDRESS` is only required once a host is set. The Mailpit-only variables `OPEN_DPP_MAIL_MAILPIT_SMTP_AUTH` / `OPEN_DPP_MAIL_MAILPIT_SMTP_ALLOW_INSECURE` were dropped from the env schema (compose still reads them).
  
  New admin instance setting `mailEnabled` (third toggle on the Settings page, lockable via `OPEN_DPP_INSTANCE_MAIL_ENABLED`, forced off while no SMTP host is set) and a 60 s per-replica cache for instance settings. Users see the same frontend whether mail is on or off: every mail-dependent flow still runs, and while mail is off its links land in the log for an admin to hand over.
  
  Mailpit was removed from the example deployment and moved behind the `mail` compose profile in the development stack (`COMPOSE_PROFILES=mail` in `.env.dev`). See the Production setup guide for SMTP setup and the security note on logged links.
  
  **Upgrading:** an existing `.env` for the example deployment still points `OPEN_DPP_MAIL_HOST` at `mailpit`, a service that no longer exists, so every mail fails to send. Comment out the `OPEN_DPP_MAIL_*` block (mail off, links logged) or point it at your SMTP server. `scripts/setup.sh` leaves an existing `.env` untouched, so re-running it does not fix this. In the development stack, an existing `.env.dev` with the mail variables set needs `COMPOSE_PROFILES=mail` added, or `make dev` no longer starts Mailpit. If only one of `OPEN_DPP_MAIL_USER` and `OPEN_DPP_MAIL_PASSWORD` has a value, the backend no longer starts: set both, or neither for a relay without authentication.

## 7.19.0

No changes in this release.

## 7.18.0

No changes in this release.

## 7.17.4

No changes in this release.

## 7.17.3

### Patch Changes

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

## 7.17.2

No changes in this release.

## 7.17.1

No changes in this release.

## 7.17.0

No changes in this release.

## 7.16.1

No changes in this release.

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

No changes in this release.

## 7.15.3

### Patch Changes

- [#1313](https://github.com/open-dpp/open-dpp/pull/1313) [`4cb0559`](https://github.com/open-dpp/open-dpp/commit/4cb0559b92de75d2d0d20ab1afbce00789e8b7e6) Thanks [@florianBieck](https://github.com/florianBieck)! - A misconfigured environment still stops the backend at startup, but the error reads differently: it begins with `Config validation error:` (was `Environment is not properly configured:`) and lists one `VARIABLE: problem` line per problem. Log alerts that match the old text need updating. An incomplete cloud auth configuration now names each missing `OPEN_DPP_AUTH_CLOUD_*` variable, and an admin user with only one of `OPEN_DPP_AUTH_ADMIN_USERNAME` and `OPEN_DPP_AUTH_ADMIN_PASSWORD` names the missing one. Variables in a `.env` file in the backend's working directory that open-dpp does not know now reach the process environment instead of being dropped, so a setting for Node.js or a library that is placed there takes effect.

## 7.15.2

No changes in this release.

## 7.15.1

### Patch Changes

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

No changes in this release.

## 7.14.4

No changes in this release.

## 7.14.3

No changes in this release.

## 7.14.2

### Patch Changes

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

No changes in this release.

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

No changes in this release.

## 7.13.4

No changes in this release.

## 7.13.3

No changes in this release.

## 7.13.2

No changes in this release.

## 7.13.1

### Patch Changes

- [#1441](https://github.com/open-dpp/open-dpp/pull/1441) [`485f284`](https://github.com/open-dpp/open-dpp/commit/485f284ee8c29f9fb81085c4bafd465a9db60d04) Thanks [@Aschenbath](https://github.com/Aschenbath)! - Keep activity history in sync with saved changes. Rolled-back changes no longer leave history entries, and retrying a save after a write conflict no longer fails on its own duplicate entry.

## 7.13.0

### Minor Changes

- [#1399](https://github.com/open-dpp/open-dpp/pull/1399) [`6c83902`](https://github.com/open-dpp/open-dpp/commit/6c83902d4339ebd85490dfef0cc8e5d2b5a7439a) Thanks [@mr42](https://github.com/mr42)! - The tree in the editor shows the value of each property in a new "Value" column, so members can read values without opening every element. Dates, numbers and the other types are formatted as in the table editor, and a long value is cut to one line with the full text on hover. The column stays empty for elements that are not properties, for properties without a value, and for properties the member is not allowed to read. The values are read-only for now.

## 7.12.3

No changes in this release.

## 7.12.2

No changes in this release.

## 7.12.1

No changes in this release.

## 7.12.0

No changes in this release.

## 7.11.0

No changes in this release.

## 7.10.1

No changes in this release.

## 7.10.0

No changes in this release.

## 7.9.0

No changes in this release.

## 7.8.3

No changes in this release.

## 7.8.2

No changes in this release.

## 7.8.1

No changes in this release.

## 7.8.0

No changes in this release.

## 7.7.2

No changes in this release.

## 7.7.1

### Patch Changes

- [#1344](https://github.com/open-dpp/open-dpp/pull/1344) [`a601aad`](https://github.com/open-dpp/open-dpp/commit/a601aad50f0707c6a52dd0f3495cdbf7057d25df) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@tsconfig/node-lts` ^24.0.1 → ^26.0.1 (dev)
  - @open-dpp/dto: `@tsconfig/node-lts` ^24.0.1 → ^26.0.1 (dev)
  - @open-dpp/env: `@tsconfig/node-lts` ^24.0.1 → ^26.0.1 (dev)
  - @open-dpp/exception: `@tsconfig/node-lts` ^24.0.1 → ^26.0.1 (dev)
  - @open-dpp/permission: `@tsconfig/node-lts` ^24.0.1 → ^26.0.1 (dev)
  - @open-dpp/testing: `@tsconfig/node-lts` ^24.0.1 → ^26.0.1 (dev)

## 7.7.0

### Minor Changes

- [#1348](https://github.com/open-dpp/open-dpp/pull/1348) [`488de6e`](https://github.com/open-dpp/open-dpp/commit/488de6e84896ec5f9d50dbe1e68802813b4b4d0c) Thanks [@mr42](https://github.com/mr42)! - Templates can be copied by one click in the templates overview

## 7.6.2

No changes in this release.

## 7.6.1

## 7.6.0

## 7.5.3

### Patch Changes

- [#1282](https://github.com/open-dpp/open-dpp/pull/1282) [`e44f838`](https://github.com/open-dpp/open-dpp/commit/e44f83840cc0cc153559bf447b8135e6214bdbaa) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/client: `zod` ^4.6.6 → ^4.6.7
  - @open-dpp/main: `zod` ^4.6.6 → ^4.6.7
  - @open-dpp/dto: `zod` ^4.6.6 → ^4.6.7
  - @open-dpp/env: `zod` ^4.6.6 → ^4.6.7
  - @open-dpp/testing: `zod` ^4.6.6 → ^4.6.7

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

## 7.5.0

## 7.4.2

## 7.4.1

## 7.4.0

### Minor Changes

- [#1259](https://github.com/open-dpp/open-dpp/pull/1259) [`cbe2287`](https://github.com/open-dpp/open-dpp/commit/cbe22870a52602914fa3d7b2ffcaa2218244cb33) Thanks [@mr42](https://github.com/mr42)! - The bulk import overview shows each config ID, which is copied on click. The template ID links to the template and opens in a new tab. All copy actions now confirm success and report failures.

## 7.3.4

## 7.3.3

## 7.3.2

## 7.3.1

## 7.3.0

## 7.2.0

### Patch Changes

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

## 7.1.2

## 7.1.1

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

## 6.4.2

## 6.4.1

## 6.4.0

## 6.3.6

## 6.3.5

## 6.3.4

### Patch Changes

- [#1108](https://github.com/open-dpp/open-dpp/pull/1108) [`f6f684e`](https://github.com/open-dpp/open-dpp/commit/f6f684ec12181df529a8f0aada265b21cb2cb7fe) Thanks [@Hentra](https://github.com/Hentra)! - A button to manage usage appears on the usage page when `OPEN_DPP_USAGE_MANAGEMENT_URL` is set. A `{organizationId}` placeholder in the URL is replaced with the current organization's ID.

## 6.3.3

## 6.3.2

### Patch Changes

- [#1076](https://github.com/open-dpp/open-dpp/pull/1076) [`6707a40`](https://github.com/open-dpp/open-dpp/commit/6707a403bfd9ff5b6c91bb3357748f815e759c64) Thanks [@Hentra](https://github.com/Hentra)! - Log every request, including frontend page visits and `/gs1` resolver hits, with a correlation id that is returned in the `x-correlation-id` response header. A caller-supplied `x-correlation-id` is reused when it is a plain token of up to 128 characters; otherwise a new one is generated. Request logs record the path without the query string, so tokens in links such as `/password-reset?token=…` stay out of the logs.

  Two new settings: `OPEN_DPP_LOG_LEVEL` sets the most verbose level that is printed (default `debug`, which hides `verbose` output printed before), and `OPEN_DPP_TRUST_PROXY` sets Express's `trust proxy` so the real client IP is logged and used for rate limiting behind a reverse proxy. Invalid `OPEN_DPP_TRUST_PROXY` values are rejected at startup.

## 6.3.1

## 6.3.0

## 6.2.4

## 6.2.3

## 6.2.2

## 6.2.1

## 6.2.0

### Minor Changes

- [#1017](https://github.com/open-dpp/open-dpp/pull/1017) [`f4c6f7c`](https://github.com/open-dpp/open-dpp/commit/f4c6f7cd1d3e50dc1376a88d14818dee768ecc33) Thanks [@mr42](https://github.com/mr42)! - Templates and passports can be filterd by multiple status and by date range. In addition, passports can also be filtered by template. Further ui improvements for passport creation dialog for long template names.

## 6.1.4

## 6.1.3

## 6.1.2

### Patch Changes

- [#976](https://github.com/open-dpp/open-dpp/pull/976) [`d1dc6c7`](https://github.com/open-dpp/open-dpp/commit/d1dc6c7116f5eb999a730a41d662c5d6368a62ce) Thanks [@mr42](https://github.com/mr42)! - Official templates are imported into an organization automatically when it's created, and can be re-imported at any time via "Import official templates" on the templates. The Github repository where the official templates are loaded from is configurable via environment variable.

## 6.1.1

## 6.1.0

### Minor Changes

- [#967](https://github.com/open-dpp/open-dpp/pull/967) [`a7a6759`](https://github.com/open-dpp/open-dpp/commit/a7a675966ff4aae683a178cf5a7ab8f8e759823b) Thanks [@florianBieck](https://github.com/florianBieck)! - Optional OAuth Provider: open-dpp can act as an OpenID Connect provider for one operator-configured Trusted Client (for example a landing page), off by default.

  - `OPEN_DPP_OAUTH_PROVIDER_ENABLED` plus `OPEN_DPP_OAUTH_PROVIDER_CLIENT_ID`, `_CLIENT_SECRET`, `_REDIRECT_URIS` and optional `_CLIENT_NAME` configure it; the client variables are validated only while the provider is enabled. The Trusted Client is written on every startup; a failed write stops the startup.
  - The Trusted Client signs Users in through `{origin}/api/v2/auth` and calls the API on their behalf with a 15-minute JWT access token carrying `open-dpp:api`; refresh tokens last 7 days, sliding.
  - The sign-in and sign-up pages continue a pending authorization; the sign-up page does so through the new `POST /api/v2/oauth-provider/continue` (`apiClient.dpp.oauthProvider.continueAuthorization`).
  - Users created without a display name get one (first and last name, or `User`), and `GET /organizations/member` reads memberships from the database.

  See `docs/guides/production-setup.md#oauth-provider`.

## 6.0.0

## 5.3.0

## 5.2.0

## 5.1.0

## 5.0.0

### Major Changes

- [#714](https://github.com/open-dpp/open-dpp/pull/714) [`66b6537`](https://github.com/open-dpp/open-dpp/commit/66b65379357517e67e4266c003f67ccf73274eb7) Thanks [@florianBieck](https://github.com/florianBieck)! - BREAKING: `OPEN_DPP_CLAMAV_PORT` was removed — put the port into `OPEN_DPP_CLAMAV_URL` (e.g. `http://clamav-rest:9000`). Existing deployments must update their `.env`, otherwise scans target the wrong port and every upload is rejected.

  `OPEN_DPP_CLAMAV_URL` is now optional: unset (or empty) disables virus scanning — uploads are accepted unscanned and a warning is logged at startup. The `clamav-rest` service was removed from the example and development compose files; see the Production setup guide (`docs/guides/production-setup.md`) to add it back.

## 4.0.1

## 4.0.0

### Major Changes

- [#716](https://github.com/open-dpp/open-dpp/pull/716) [`e3a23b6`](https://github.com/open-dpp/open-dpp/commit/e3a23b6804ff11fb57fd3471aec790185ef03ae6) Thanks [@Hentra](https://github.com/Hentra)! - Simplified installation with breaking configuration changes.

  The Ollama AI provider was removed; Mistral (`codestral-latest`) is now the only supported provider. `OPEN_DPP_OLLAMA_URL` was dropped from the env schema and the `ollama` value was removed from the `AiProvider` enum in the API client. Existing AI configurations using Ollama must be migrated to Mistral (set `OPEN_DPP_MISTRAL_API_KEY`).

  MongoDB configuration now accepts either a connection URI or individual connection settings: provide `OPEN_DPP_MONGODB_URI`, or all of `OPEN_DPP_MONGODB_HOST`, `OPEN_DPP_MONGODB_PORT`, `OPEN_DPP_MONGODB_USER` and `OPEN_DPP_MONGODB_PASSWORD`. Host/port setups without credentials no longer pass validation. `OPEN_DPP_MONGODB_USER`, `OPEN_DPP_MONGODB_PASSWORD` and `OPEN_DPP_MONGODB_DATABASE` are optional when using a URI; `OPEN_DPP_MONGODB_DATABASE` defaults to `management`.

  The example deployment was simplified (MongoDB single-node replica set with Mailpit for local development) and a new production setup guide covers MongoDB, SMTP and S3-compatible storage.

## 3.6.0

## 3.5.0

## 3.4.0

## 3.3.0

## 3.2.0

## 3.1.4

## 3.1.3

## 3.1.2

## 3.1.1

## 3.1.0

## 3.0.0

## 2.10.0

## 2.9.0

## 2.8.0

## 2.7.0

### Minor Changes

- [#601](https://github.com/open-dpp/open-dpp/pull/601) [`403f74e`](https://github.com/open-dpp/open-dpp/commit/403f74ef849fe2fcb5d5fd0771783584fb801928) Thanks [@mr42](https://github.com/mr42)! - Represent links as Property with valueType AnyUri instead of using ReferenceElement. Add api versioning to REST-API.

## 2.6.0

## 2.5.0

## 2.4.0

### Minor Changes

- [#580](https://github.com/open-dpp/open-dpp/pull/580) [`d5f0b69`](https://github.com/open-dpp/open-dpp/commit/d5f0b69cdd15f8d13b5bfe7f9c7e66534b79d2da) Thanks [@mr42](https://github.com/mr42)! - Add activity history to passports and templates.

## 1.0.0

### Major Changes

- [#520](https://github.com/open-dpp/open-dpp/pull/520) [`cf7dbd0`](https://github.com/open-dpp/open-dpp/commit/cf7dbd0d01313e50d4eec39a65944d98f417ba88) Thanks [@florianBieck](https://github.com/florianBieck)! - Added granular passport UI customization capabilities and refactored presentation layer into permalink structure.

## 0.6.0

### Minor Changes

- [#575](https://github.com/open-dpp/open-dpp/pull/575) [`9e62648`](https://github.com/open-dpp/open-dpp/commit/9e62648707401f6d50dc54bbb1fd4f892a49dad6) Thanks [@mr42](https://github.com/mr42)! - Use swagger documentation instead of vitest open api documentation. Correct parameter syntax in open api documentation from :id to {id}.

## 0.5.0

### Minor Changes

- [#572](https://github.com/open-dpp/open-dpp/pull/572) [`4d5c918`](https://github.com/open-dpp/open-dpp/commit/4d5c9182459b9d46793b88fbd6193c512a1c3b9c) Thanks [@mr42](https://github.com/mr42)! - Add endpoint to modify value of submodel.

## 0.4.4

### Patch Changes

- [#544](https://github.com/open-dpp/open-dpp/pull/544) [`19bce7c`](https://github.com/open-dpp/open-dpp/commit/19bce7c2e336f8d4ec53eab6de48315188aaa04f) Thanks [@mr42](https://github.com/mr42)! - Add instance setting OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_ENABLED. If it is disabled only administrators are allowed to add new organizations. In addition the list of pending invitations are shown for new registered users and also within the profile view. Furthermore, the routing flow for users without organization has been corrected.

- [#564](https://github.com/open-dpp/open-dpp/pull/564) [`8b0e301`](https://github.com/open-dpp/open-dpp/commit/8b0e30179a1d874e927b94be0877212985a97b69) Thanks [@Hentra](https://github.com/Hentra)! - Change Id and id to ID in frontend

## 0.4.3

## 0.4.2

## 0.4.1

## 0.4.0

### Minor Changes

- [#513](https://github.com/open-dpp/open-dpp/pull/513) [`ca55ba0`](https://github.com/open-dpp/open-dpp/commit/ca55ba0529752cdd852ba41fcc357dfc1b27bacb) Thanks [@florianBieck](https://github.com/florianBieck)! - Updated dependencies to minor and patch versions

## 0.3.0

## 0.2.2

## 0.2.1

## 0.2.0

## 0.1.4

### Patch Changes

- [#464](https://github.com/open-dpp/open-dpp/pull/464) [`48fc474`](https://github.com/open-dpp/open-dpp/commit/48fc474a3e54a1aa0a1f0601fa9af1215dfea86c) Thanks [@florianBieck](https://github.com/florianBieck)! - Change lint and format tooling to oxlint and oxfmt.

## 0.1.3

## 0.1.2

## 0.1.1

### Patch Changes

- [#495](https://github.com/open-dpp/open-dpp/pull/495) [`69e6c29`](https://github.com/open-dpp/open-dpp/commit/69e6c2929e3a5d1a23fa85126dcf42478c28bc06) Thanks [@florianBieck](https://github.com/florianBieck)! - Implementing a status endpoint and UI changes to display a version.
