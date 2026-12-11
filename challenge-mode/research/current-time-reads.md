# Where open-dpp reads the current time today

Research for [Where open-dpp reads the current time today](https://github.com/open-dpp/open-dpp/issues/1417), part of the map [Wayfinder: Challenge Mode, a research instrument for moderated usability interviews](https://github.com/open-dpp/open-dpp/issues/1413). Researched 2026-12-11. Throwaway branch `research/current-time-reads`, never merged.

This file gives facts and counts. It recommends no design; that is the decision ticket [How backend and client read simulated time](https://github.com/open-dpp/open-dpp/issues/1426).

**How to read the citations**

- Repo paths are on `main` at commit `f3d1d90e449cbfd7f852ba3c3d41a9065902948e` (2026-12-10). `path:line` can be opened at `https://github.com/open-dpp/open-dpp/blob/f3d1d90e449cbfd7f852ba3c3d41a9065902948e/<path>#L<line>`.
- In the tables, `main/` stands for `apps/main/src/` and `client/` for `apps/client/src/`.
- Library code is cited from the published package at the version in `pnpm-lock.yaml`, as `package@version: file:line`, readable at `https://unpkg.com/<package>@<version>/<file>`. Documentation is cited by a tag in square brackets; the tags are resolved under [Sources](#sources).

## Answer in brief

**Counts** (specs, test helpers and fixtures are counted apart, see section 2):

| | Direct reads of the clock | Files | Calls through a helper | Uses in total |
|---|---|---|---|---|
| Backend `apps/main/src` | 50 | 34 | 13 calls of `DateTime.now()` in 7 more files | 62 |
| Client `apps/client/src` | 10 | 6 | 1 call of `getNowInCurrentTimezone()` in 1 more file | 10 |
| Packages `packages/*/src` | 5 | 1 (`packages/exception`) | 0 | 5 |
| **Sum** | **65** | **41** | **14** | **77** |
| Specs, test helpers, fixtures | 324 matching lines in 78 files | | | |

A "use" is a place that needs the current time: a direct read or a helper call. The two helpers' own reads are direct reads but not uses, which is why 50 + 13 gives 62 and 10 + 1 gives 10.

**One source today?** No, on either side.

- Backend: `DateTime.now()` (`apps/main/src/lib/date-time.ts:1-7`) serves 13 of 62 uses. The other 49 call `new Date()` or `Date.now()` in place. 34 of the 62 uses sit in `domain/` classes, mostly static `create()` factories.
- Client: `getNowInCurrentTimezone()` (`apps/client/src/lib/time.ts:12-14`) serves 1 of 10 uses.
- Below open-dpp's own code, time is read by better-auth (171 occurrences in the `better-auth` package alone), by Mongoose for 4 schemas with `timestamps: true`, by `@nestjs/throttler`, by jose for the JWT `exp` check, by MongoDB for 4 TTL indexes, and in the browser by dayjs, the PrimeVue DatePicker and the cookie store (section 6).

**What the uses are for:**

| Purpose | Backend | Client | Packages | Sum |
|---|---|---|---|---|
| Audit timestamp (`createdAt`, `updatedAt`, `requestedAt`, `appliedAt`, …) | 45 | 0 | 0 | 45 |
| Expiry decision | 5 | 1 | 0 | 6 |
| Token or session validity | 3 | 0 | 0 | 3 |
| Display (file name, error-response timestamp) | 3 | 1 | 5 | 9 |
| Ordering or filtering (default "until now" ranges) | 1 | 3 | 0 | 4 |
| Other (durations, ids) | 5 | 5 | 0 | 10 |
| **Sum** | **62** | **10** | **5** | **77** |

**The two lists, in short** (full lists in section 8):

- **Would have to obey a Challenge Session's offset for an expiry to be triggered by a jump forward: 6 uses.** Three decide the only time rule of the product domain, the monthly AI token Quota (`policy.service.ts:63`, `quota.ts:35`, `quota.ts:85`). Three belong to invitation expiry (`invitations.repository.ts:58`, the client's `ProfileInvitationsView.vue:16`, and `invitation.ts:54`, whose result is never stored). Invitation expiry is also decided by better-auth and by a MongoDB TTL index, which open-dpp code cannot hand an offset. No subscription or publication expiry exists; its reads will be new code.
- **Must never shift: 65 uses.** 45 audit timestamps, 3 token and session reads, 17 diagnostics and mechanics (request durations, ids, error-response timestamps). To these come all reads inside better-auth, jose, the throttler, MongoDB TTL and the browser cookie store, which decide session, API key, token, verification-link and rate-limit validity.
- **Neither list: 6 uses** that show or send "now" without deciding an expiry: default query ranges and download file names (section 8.3). They are where a shifted and an unshifted clock meet stored timestamps.

**Issue #1200** plans Temporal for display and date math. Nothing is started: no assignee, comment, linked pull request or branch. It creates no single place where time is read; it keeps `Date` at the edges and would add `Temporal.Now` as a second global way to read the clock next to `Date` (section 9).

**Carrying a per-request value.** Node's `AsyncLocalStorage` is stable, and NestJS documents it as the alternative to request-scoped providers but ships no abstraction for it; `nestjs-cls` 7.1.0 supports NestJS 10 to 12. open-dpp uses neither today. The global `AuthGuard` attaches `session`, `user` and `member` to the Express request, after better-auth has already checked the session's expiry. Time is also read outside any request: by three startup hooks, by bulk-import runs and by the socket.io chat (section 10.5).

## 1. Method and scope

Scope: `apps/main/src`, `apps/client/src`, `packages/*/src` on `main`. Counted apart as tests: `*.spec.ts`, `*.test-helpers.ts`, `*.test-env.ts`, `*.test.context.ts`, everything under a `fixtures/` or `testing-utils/` directory, and all of `packages/testing`.

Searched with ripgrep 16 (PCRE mode where a lookaround is needed). Patterns:

- `new Date\(\s*\)`, `Date\.now`, `dayjs\(\s*\)`, `DateTime\.now\(`, `getNowInCurrentTimezone\(`: these find the 65 direct reads and the 14 helper calls.
- `new Date\b(?!\s*\()` and `(?<!new )(?<![.\w])Date\(\)`: a bare `new Date` or a `Date()` call. No hit.
- `performance\.now`, `hrtime`, `process\.uptime`: no hit outside one spec (`packages/dto/src/unique-product-identifiers/gs1/gs1-digital-link.spec.ts:39`).
- `Date\.now\b[^(]` (the function passed as a value, e.g. `default: Date.now`), `\$currentDate`, `\$\$NOW`, `getTimestamp`: no hit.
- Imports of `moment`, `date-fns`, `luxon`, a Temporal polyfill, and `Temporal\.`: no hit. dayjs is the only date library (15 client files, 2 backend files).
- `timestamps`, `expireAfterSeconds`, `expires`, `ttl`, `expiresIn`, `setInterval`, `setTimeout`, `uuid` v1/v6/v7, `new ObjectId()`: hits are listed in sections 6 and 7.

Every pattern with an empty result was first run against a line that must match (a synthetic line per pattern, piped into the same `rg` call) and matched it. The first attempt at the bare-`Date()` pattern also matched `new Date()`; the pattern above is the corrected one.

`new Date(x)` with an argument parses or copies a given time and is not a read (40 lines; `new Date(undefined)` is an invalid date, not now). `dayjs(x)` is different: with `x === undefined` it means "now" (`dayjs@1.11.23: esm/index.js:80`). The 21 `dayjs(x)` call sites were looked at one by one: each passes a value that is guarded against being empty or typed as required (a DTO field or a function parameter). None passes an optional value unguarded.

## 2. Counts

| Area | Direct reads | Files with a direct read | Helper calls | Files with only helper calls |
|---|---|---|---|---|
| `apps/main/src` | 50 | 34 | 13 | 7 |
| `apps/client/src` | 10 | 6 | 1 | 1 |
| `packages/exception/src` | 5 | 1 | 0 | 0 |
| other `packages/*/src` | 0 | 0 | 0 | 0 |

The scope holds 566 backend, 345 client and 167 package source files that are not tests, so 49 of 1,078 files take part.

Three more places take the time through an id generator: `uuid` v7 in `apps/main/src/analytics/domain/passport-metric.ts:40`, and `new ObjectId()` in `apps/main/src/identity/organizations/domain/member.ts:47` and `apps/main/src/identity/organizations/domain/organization.ts:60`.

**Backend uses by layer:** 34 in `domain/`, 17 in `infrastructure/`, 4 in `presentation/`, 2 in `application/`, 5 elsewhere (`body-handler.ts`, the logger middleware, one migration script). The repo's own rule for `domain/` is "Pure domain logic, no framework deps" (`CLAUDE.md`, section "Domain-Driven Design Module Structure").

**Backend uses by module:** identity 17, traceability-events 7, bulk-import 7, ai 6, aas 4, policy 3, and 2 or fewer each in presentation-configurations, permalink, passports, migrations, media, common, activity-history, templates, analytics, `body-handler.ts`.

**Tests, counted apart:** lines that match the same patterns: 299 in 64 files under `apps/main/src`, 16 in 8 files under `apps/client/src`, 2 in 1 file in `packages/dto`, 7 in 5 files in `packages/testing`. How tests control time today:

- `vi.spyOn(DateTime, "now")`: 4 places in 2 specs (`apps/main/src/passports/presentation/passport.controller.spec.ts:348`, `:398`, `:1390`; `apps/main/src/templates/presentation/template.controller.spec.ts:410`).
- `vi.spyOn(Date, "now")`: 2 specs (`apps/main/src/ai/ai-configuration/infrastructure/ai-configuration.service.spec.ts:42`, `apps/main/src/ai/ai-configuration/presentation/ai-configuration.controller.spec.ts:158`). This works only because those files read `new Date(Date.now())`.
- `vi.mock("../lib/time")`: 1 client spec (`apps/client/src/stores/analytics.spec.ts:30`).
- `vi.useFakeTimers`: 5 places in 3 specs, for `setInterval` and UI timers, not for the date.
- A `now` parameter with a default: `revoke-token.ts:17`, `:32`; `user-legal-consent-hook.ts:31`; `direct-guest-access.ts:35`, `:70`; `registry-export-zip.writer.ts:16-20`; `Quota.needsReset(now)` at `quota.ts:62`; `GuestAccess.accept(user, now)` and `revoke(now)` at `direct-guest-access.ts:126`, `:145`. Most `create()` factories also accept `createdAt`.

## 3. Inventory: backend (`apps/main/src`)

### 3.1 The helper

`apps/main/src/lib/date-time.ts:1-7` exports `DateTime.now()`, which returns `new Date(Date.now())` (line 2). Its 13 callers are all audit timestamps:

| File and line | What the time becomes |
|---|---|
| `main/bulk-import/domain/bulk-import-config.ts:55` | `createdAt`, `updatedAt` of a new config |
| `main/bulk-import/domain/bulk-import-config.ts:146` | `updatedAt` on change |
| `main/bulk-import/domain/bulk-import-product-link.ts:45` | `createdAt` |
| `main/bulk-import/domain/bulk-import-run.ts:76` | `createdAt` of a run; runs are paged by it (`main/bulk-import/infrastructure/bulk-import-run.repository.ts:64`) |
| `main/bulk-import/domain/bulk-import-run.ts:142` | `startedAt` |
| `main/bulk-import/domain/bulk-import-run.ts:169`, `:180` | `finishedAt` (completed, interrupted) |
| `main/passports/domain/passport.ts:66` | `createdAt`, `updatedAt` of a new Passport; lists are paged by `createdAt` (`main/lib/repositories.ts:142`) |
| `main/permalink/domain/permalink.ts:78` | `createdAt`, `updatedAt` of a new Permalink; Permalinks are ordered by `createdAt` (`main/permalink/infrastructure/permalink.repository.ts:273`, `:320`, `:405`) |
| `main/permalink/domain/permalink.ts:242` | `updatedAt` on change |
| `main/presentation-configurations/domain/presentation-configuration.ts:84` | `createdAt`, `updatedAt`; ordered by `createdAt` (`main/presentation-configurations/infrastructure/presentation-configuration.repository.ts:64`, `:94`) |
| `main/presentation-configurations/domain/presentation-configuration.ts:301` | `updatedAt` on change |
| `main/templates/domain/template.ts:57` | `createdAt`, `updatedAt` of a new Template |

### 3.2 Audit timestamps read in place (32 uses)

| File and line | What the time becomes |
|---|---|
| `main/aas/infrastructure/serialization/aas-serialization.service.ts:118`, `:119` | `createdAt`, `updatedAt` of an imported Passport |
| `main/aas/infrastructure/serialization/aas-serialization.service.ts:141`, `:142` | `createdAt`, `updatedAt` of an imported Template |
| `main/activity-history/domain/activities/activity-header.ts:45` | `createdAt` of every activity (the activity history). No caller passes a value: the one construction site is `main/activity-history/domain/activities/shared.activity.ts:30-35`. Activities are paged and filtered by it (`main/activity-history/infrastructure/activity.repository.ts:59-64`, `:105`) |
| `main/ai/ai-configuration/domain/ai-configuration.ts:66` | `createdAt`, `updatedAt` of a new AI configuration |
| `main/ai/ai-configuration/infrastructure/ai-configuration.service.ts:27` | `updatedAt` of the domain object on every load: the stored value is not read back |
| `main/ai/ai-configuration/infrastructure/ai-configuration.service.ts:41`, `:45` | `updatedAt` on save, `createdAt` on insert |
| `main/analytics/presentation/passport-metric.controller.ts:41` | `date` of a page view, the time field of the `passport_metrics` time-series collection (`main/analytics/infrastructure/passport-metric.schema.ts:23-29`). The endpoint accepts anonymous callers (`@OptionalAuth()`, line 23) |
| `main/identity/auth/infrastructure/mappers/session.mapper.ts:29` | `updatedAt` in `SessionMapper.toPersistence`. Only a spec calls it (`main/identity/auth/infrastructure/mappers/session.mapper.spec.ts:50`) |
| `main/identity/auth/infrastructure/oauth-provider/trusted-client-upsert.ts:87` | `createdAt`, `updatedAt` of the Trusted Client row, written at startup |
| `main/identity/email-change-requests/domain/email-change-request.ts:62` | `requestedAt` of an Email Change Request. Also the anchor of a TTL index (section 7) and shown to the User (`client/components/profile/EmailChangeCard.vue:55-62`) |
| `main/identity/guest-access/domain/direct-guest-access.ts:70` | `createdAt` of a guest access |
| `main/identity/guest-access/application/services/guest-access.service.ts:141` | `acceptedAt` |
| `main/identity/guest-access/application/services/guest-access.service.ts:196` | `revokedAt`. Also the anchor of a TTL index (section 7) |
| `main/identity/organizations/domain/member.ts:45` | `createdAt` of a Member, stored by `main/identity/organizations/infrastructure/adapters/members.repository.ts:19-26`. The oldest membership picks a session's active Organization (`main/identity/organizations/infrastructure/active-organization-gate.ts:32-35`) |
| `main/identity/organizations/domain/organization.ts:59` | `createdAt` of the domain object. The stored Organization is created by better-auth, which gets no timestamp (`main/identity/organizations/infrastructure/adapters/organizations.repository.ts:26-35`) |
| `main/identity/users/domain/user.ts:91` | `createdAt`, `updatedAt` of the domain object. The stored User is created by better-auth, which gets no timestamp (`main/identity/users/infrastructure/adapters/users.repository.ts:24-42`) |
| `main/identity/users/domain/user.ts:118` | `updatedAt` on every change of a User, stored by `main/identity/users/infrastructure/adapters/users.repository.ts:114-127` |
| `main/identity/users/infrastructure/user-legal-consent-hook.ts:31` | `termsAcceptedAt`, the moment a visitor accepted the terms at sign-up (line 42) |
| `main/media/domain/media.ts:83` | `createdAt`, `updatedAt` of a new media file |
| `main/media/infrastructure/media.service.ts:271` | `updatedAt` on save; sent as `Last-Modified` (`main/media/presentation/media-response.ts:21-22`) |
| `main/migrations/domain/applied-migration.ts:11` | `appliedAt` in the `migrations` collection, written by the migration runner (`main/migrations/application/services/migration-runner.service.ts:64`) |
| `main/migrations/scripts/20261202113000-set-official-permalinks.ts:250` | `updatedAt` of Permalinks a migration changes |
| `main/traceability-events/domain/traceability-event-wrapper.ts:69`, `:70` | `createdAt`, `updatedAt` of a new traceability event |
| `main/traceability-events/domain/traceability-event-wrapper.ts:103`, `:104` | fallback when a stored event has no timestamps |
| `main/traceability-events/infrastructure/traceability-events.service.ts:36` | `updatedAt` when an event is stored |
| `main/traceability-events/infrastructure/pending-ip-checks.repository.ts:29` | `createdAt` of a pending ip check |
| `main/traceability-events/infrastructure/pending-ip-erasures.repository.ts:25` | `createdAt` of a pending ip erasure |

### 3.3 Expiry decisions (5 uses)

| File and line | What is decided |
|---|---|
| `main/policy/infrastructure/policy.service.ts:63` | Has the Quota's period ended? `now` goes to `quota.needsReset(now)` (line 64), which compares year, month and day in the process's local time zone (`main/policy/domain/quota.ts:62-77`). If so the count is set to 0 (lines 65-66) |
| `main/policy/domain/quota.ts:85` | `lastSetBack`, the start of the new period, at a reset |
| `main/policy/domain/quota.ts:35` | `lastSetBack` of a new Quota. `getNextReset()` derives the next reset from it without a read (`quota.ts:104-123`) |
| `main/identity/organizations/infrastructure/adapters/invitations.repository.ts:58` | Is there a pending invitation that has not expired (`expiresAt: { $gte: new Date() }`)? |
| `main/identity/organizations/domain/invitation.ts:54` | `createdAt` and `expiresAt = now + 7 days` (lines 51-56) of the domain object. Neither reaches the database: `InvitationsRepository.save` passes only email, role and organization to better-auth (`invitations.repository.ts:65-76`), and better-auth sets `expiresAt` to 48 hours (`better-auth@1.6.17: dist/plugins/organization/adapter.mjs:606`), because `organization({...})` sets no `invitationExpiresIn` (`main/identity/auth/auth.provider.ts:333-361`) |

One Quota exists: `AI_TOKEN_QUOTA` with period `month` (`main/policy/domain/policy-rules.ts:23-29`). `CONTEXT.md` defines a Quota as "A cap on how much an Organization may consume within a period, such as AI tokens per month. Consumption starts over with each new period". The read at `policy.service.ts:63` is reached from three kinds of code:

- HTTP requests: `PolicyGuard` (`main/policy/presentation/policy.guard.ts:53`) and the policy utilization endpoint (`main/policy/presentation/policy.controller.ts:25` via `main/policy/application/services/policy-management.service.ts:67-80`).
- The socket.io chat: `main/ai/chat.service.ts:63` and `:129`. The Quota charged is that of the Passport's Organization, and the caller may be anonymous (`main/ai/presentation/chat.gateway.ts:34-46`).
- Bulk-import runs: a run checks policies while it runs (`main/bulk-import/application/services/bulk-import-run.service.ts:264`), also after it was resumed at startup.

Startup itself reaches only `quota.ts:35`: `PolicyInitializerService` creates the Quota of every Organization that has none (`main/policy/infrastructure/policy-initializer.service.ts:14-31`, `main/policy/application/services/policy-management.service.ts:16-27`).

### 3.4 Tokens and sessions (3 uses)

| File and line | What the time is for |
|---|---|
| `main/identity/email-change-requests/domain/revoke-token.ts:17` | `exp = now + 24 h` of the signed Revoke link (`main/identity/email-change-requests/application/services/email-change-requests.service.ts:14`, `:89-93`) |
| `main/identity/email-change-requests/domain/revoke-token.ts:32` | Rejects a Revoke token whose `exp` has passed (line 52), on an anonymous endpoint (`main/identity/email-change-requests/presentation/revoke-email-change.controller.ts:33-46`) |
| `main/identity/auth/domain/session.ts:78` | `createdAt`, `updatedAt` and a default `expiresAt` of now + 7 days (line 80) for the session object the `AuthGuard` builds for one request from an API key or an OAuth access token (`main/identity/auth/infrastructure/guards/auth.guard.ts:172-176`, `:189-194`). It is never stored (`session.ts:98-99`) |

Everything else about sessions, API keys, OAuth tokens and verification links is decided inside libraries (section 6.3).

### 3.5 Display (3 uses)

| File and line | What is shown |
|---|---|
| `main/passports/presentation/registry-export-zip.writer.ts:20` | The date in the download name `eu-registry-export-YYYY-MM-DD.zip` (line 26) |
| `main/body-handler.ts:48`, `:57` | `timestamp` of the 413 and 400 error bodies |

### 3.6 Ordering and filtering (1 use)

| File and line | What is filtered |
|---|---|
| `main/activity-history/infrastructure/activity.repository.ts:54` | When a caller gives no period, activities are read up to now (`createdAt <= now`, lines 59-64) |

Cursor pagination itself reads no clock. A cursor is the base64url JSON of `{ createdAt, id }` of the last row (`main/pagination/pagination.ts:31-39`), and pages are sorted by stored `createdAt` and id: `main/lib/repositories.ts:130-152`, `main/activity-history/infrastructure/activity.repository.ts:81-112`, `main/bulk-import/infrastructure/bulk-import-run.repository.ts:57-74`, `main/permalink/infrastructure/permalink.repository.ts:370-418`. The order therefore depends on the audit timestamps of 3.1 and 3.2.

### 3.7 Other (5 uses)

| File and line | What the time is for |
|---|---|
| `main/common/middleware/logger.middleware.ts:30`, `:35` | Duration of every HTTP request, for the access log |
| `main/ai/presentation/chat.gateway.ts:40`, `:59` | Processing time of a chat message, for the log |
| `main/identity/auth/domain/session.ts:31` | Seconds prefix of the id of the per-request session object of 3.4 |

## 4. Inventory: client (`apps/client/src`)

| File and line | Purpose | What the time is for |
|---|---|---|
| `client/view/profile/ProfileInvitationsView.vue:16` | Expiry decision | `dayjs(expiresAt).isSameOrBefore(dayjs())`: an expired invitation loses its Accept button and shows "Expired" (lines 57-64) |
| `client/composables/activity-history.ts:35` | Filtering | Default period of the activity history, one month back until now (lines 35-36), sent to the backend as `startDate` and `endDate` (lines 47-51, 61-65) |
| `client/components/activity-history/EditorActivityHistory.vue:121` | Filtering | The same default period on refresh (lines 120-126) |
| `client/lib/time.ts:13` | (helper) | `getNowInCurrentTimezone()` returns `dayjs().toDate()` |
| `client/components/analytics/MetricQuery.vue:51` | Filtering | Calls the helper: default date of the analytics range (lines 47-56), sent as `startDate` and `endDate` (lines 63-77) |
| `client/composables/registry-export.ts:33` | Display | The date in the download name of the EU registry export |
| `client/stores/ai-agent.ts:50`, `:63`, `:77`, `:117`, `:123` | Other | `Date.now()` as the id of a chat message in the local list |

The map's reference fact "Six client files read the current time" holds: six files contain a direct read, and a seventh (`MetricQuery.vue`) reads through the helper.

Every other date in the client formats or parses a value the backend sent and reads no clock: `client/components/admin/AdminUsersList.vue:52`, `client/view/integrations/BulkImportListView.vue:201`, `client/view/profile/ApiKeysView.vue:70`, `client/components/organizations/OrganizationsAdminList.vue:36`, `client/components/digital-product-document/DigitalProductDocumentTable.vue:73`, `:80`, `client/components/activity-history/ActivityHistory.vue:66`, `:110`, `client/components/profile/EmailChangeCard.vue:58-61`, `client/stores/analytics.ts:85`, `client/lib/date-value.ts`, `client/lib/day-period.ts`.

The client holds no timer that polls (`setInterval`: no hit). The two `setTimeout` calls are fixed UI delays (`client/components/admin/ChangeRoleDialog.vue:76`, `client/components/organizations/CreateOrganizationForm.vue:24`).

## 5. Inventory: packages

`packages/exception/src/exception.handler.ts:14`, `:29`, `:44`, `:59`, `:74`: the `timestamp` field of five error-response bodies (display). The backend registers these filters globally (`apps/main/src/main.ts:142-148`). `packages/dto`, `packages/api-client`, `packages/env` and `packages/permission` read no clock.

## 6. Time read below open-dpp's code

None of this is counted in section 2. It is listed because a time source in open-dpp's own code does not reach it.

### 6.1 Mongoose timestamps

Four schemas set `timestamps: true`: `limits` (`apps/main/src/policy/infrastructure/limit.schema.ts:4`), `quotas` (`apps/main/src/policy/infrastructure/quota.schema.ts:5`), `traceability_events` (`apps/main/src/traceability-events/infrastructure/traceability-event.document.ts:17`) and unique product identifiers (`apps/main/src/unique-product-identifier/infrastructure/unique-product-identifier.schema.ts:28-31`). One write switches it off (`apps/main/src/traceability-events/infrastructure/traceability-events.service.ts:137`). No schema uses `default: Date.now`. All other schemas with `createdAt` or `updatedAt` get the value from the code in section 3.

Mongoose documents the clock it uses: "By default, Mongoose uses `new Date()` to get the current time. If you want to overwrite the function Mongoose uses to get the current time, you can set the `timestamps.currentTime` option. Mongoose will call the `timestamps.currentTime` function whenever it needs to get the current time." [MONGOOSE-GUIDE] The default is one function, `Mongoose.prototype.now`, of which the source says "You may stub out this function using a tool like Sinon for testing" (`mongoose@9.7.0: lib/mongoose.js:1236-1246`; used at `lib/helpers/timestamps/setupTimestamps.js:25-26`, `:50-51`).

### 6.2 MongoDB TTL indexes

| Collection | Index | Declared at |
|---|---|---|
| `session` | `expiresAt`, `expireAfterSeconds: 0` | `main/identity/auth/infrastructure/schemas/session.schema.ts:51-52`; built by the migration `main/migrations/scripts/20261130093941-create-session-indexes.ts:24`, because the app does not register that schema (`session.schema.ts:47-48`) |
| `invitation` | `expiresAt`, `expireAfterSeconds: 0` | `main/identity/organizations/infrastructure/schemas/invitation.schema.ts:39-42` |
| `email_change_request` | `requestedAt`, `expireAfterSeconds: 3600` | `main/identity/email-change-requests/infrastructure/schemas/email-change-request.schema.ts:7`, `:48-51` |
| `guest_access` | `revokedAt`, `expireAfterSeconds: 0`, only where `revokedAt` exists | `main/identity/guest-access/infrastructure/schemas/guest-access.schema.ts:99-104` |

MongoDB's documentation: "TTL indexes expire documents after the specified number of seconds has passed since the indexed field value." "A background thread in `mongod` reads the values in the index and removes expired documents from the collection." "The background task that removes expired documents runs every 60 seconds." [MONGO-TTL] With `expireAfterSeconds: 0`: "If the indexed date field contains a date in the past, MongoDB considers the document expired." [MONGO-EXPIRE] Neither page names the clock. The deletion runs inside the database server, so no value held in the Node process takes part in it.

### 6.3 better-auth

better-auth creates and checks sessions, verification links, invitations, API keys and OAuth tokens. It calls `new Date()` and `Date.now()` in place. Occurrences in the published packages at 1.6.17: 171 in 51 files of `better-auth`, 27 in 9 files of `@better-auth/core`, 22 in 2 files of `@better-auth/oauth-provider`, 17 in 1 file of `@better-auth/api-key`. Its one date helper is `getDate(span, unit)`, which returns `new Date(Date.now() + span)` (`better-auth@1.6.17: dist/utils/date.mjs:2-4`).

No option to supply a clock was found: the words `clock`, `currentDate`, `timeSource` and `dateProvider` do not occur in the type declarations (`dist/**/*.d.mts`) of `better-auth@1.6.17` or `@better-auth/core@1.6.17`, and the session documentation names none [BA-SESSION].

| What | Where open-dpp configures it | Value | Where better-auth reads the clock |
|---|---|---|---|
| Session lifetime | not set: `betterAuth({...})` has no `session` key (`main/identity/auth/auth.provider.ts:153-368`) | default 7 days, refreshed when older than 1 day (`@better-auth/core@1.6.17: dist/types/init-options.d.mts:784-795`); "The session expires after 7 days by default" [BA-SESSION] | expiry check `better-auth@1.6.17: dist/api/routes/session.mjs:189`; sliding refresh `:214`, `:234` |
| Email verification link, also the Email Change link | `emailVerification.expiresIn` = 3600 s (`auth.provider.ts:235-237`) | 1 hour | inside the plugin (not traced line by line) |
| Password reset link | not set | default 1 hour (`init-options.d.mts:614-619`) | inside the plugin (not traced) |
| Invitation | not set (`auth.provider.ts:333-361`) | default 48 hours (`better-auth@1.6.17: dist/plugins/organization/adapter.mjs:606`) | on accept and reject `dist/plugins/organization/routes/crud-invites.mjs:268`, `:502`; when listing `adapter.mjs:648`, `:660` |
| API key | `expiresIn` in seconds from `expiresInDays` (`main/identity/api-keys/application/services/api-keys.service.ts:29`, `main/identity/api-keys/infrastructure/api-keys.repository.ts:75-80`); the client also creates one for 28 days (`client/view/integrations/IntegrationView.vue:41-45`) | presets 30, 90, 180, 365 days (`packages/dto/src/api-keys/api-key.dto.ts:4`) | set at `@better-auth/api-key@1.6.17: dist/index.mjs:837`; checked at `:1653` |
| API key rate limit | 100 requests per 60 s (`auth.provider.ts:327-331`) | | `@better-auth/api-key@1.6.17: dist/index.mjs:1598-1599` |
| OAuth access token | `accessTokenExpiresIn` = 15 min (`main/identity/auth/infrastructure/oauth-provider/oauth-provider-plugins.ts:63`, `main/identity/auth/domain/trusted-client-access-token.ts:20`) | | issued by the plugin; checked by jose, see 6.4 |
| OAuth refresh token | `refreshTokenExpiresIn` = 7 days, sliding (`oauth-provider-plugins.ts:64`, `trusted-client-access-token.ts:22-27`) | | inside the plugin (not traced) |

better-auth also writes `createdAt` and `updatedAt` of users, sessions, accounts, Organizations, Members it creates, invitations and API keys, with its own reads (for example `adapter.mjs:189`, `:614`; `@better-auth/api-key@1.6.17: dist/index.mjs:830-831`). `lastLoginAt` copies the session's `updatedAt`, which better-auth set (`main/identity/users/infrastructure/user-last-login-hook.ts:29-34`).

### 6.4 JWT verification (jose)

The `AuthGuard` verifies a Trusted Client's access token with `verifyJwsAccessToken` (`main/identity/auth/infrastructure/oauth-provider/access-token-verifier.ts:72`), which calls jose's `jwtVerify(token, keys, opts.verifyOptions)` (`@better-auth/core@1.6.17: dist/oauth2/verify.mjs:64`). jose's option `currentDate` is the "Date for NumericDate comparisons. Defaults to `new Date()`." [JOSE] open-dpp passes `issuer`, `audience` and `algorithms` as `verifyOptions` and no `currentDate` (`access-token-verifier.ts:65-69`). The key set is cached for five minutes (`access-token-verifier.ts:62`).

### 6.5 Rate limits (`@nestjs/throttler`)

Three limits: 1000 per 60 s as module default (`main/identity/users/users.module.ts:23`), 3 per hour for password-confirmed changes (`main/identity/users/presentation/users.controller.ts:56`, `:103-104`, `:120-121`), 60 per 60 s for Carrier Exports (`main/permalink/presentation/carrier-export.controller.ts:10`, `:18-19`). The built-in storage keeps the windows with `Date.now()` (`@nestjs/throttler@6.8.0: dist/throttler.service.js:33`, `:73`, `:92`, `:118`).

### 6.6 Ids that embed the time

`uuid` v7 for page-view metrics, whose id "must be sortable by date" (`main/analytics/domain/passport-metric.ts:33`, `:40`), and `new ObjectId()` for Organization and Member ids (`main/identity/organizations/domain/organization.ts:60`, `main/identity/organizations/domain/member.ts:47`).

### 6.7 In the browser

- dayjs: `dayjs()` without an argument returns `new Date()` (`dayjs@1.11.23: esm/index.js:80`).
- The PrimeVue DatePicker reads `new Date()` nine times, among them for the "today" cell (`primevue@4.5.5: datepicker/DatePicker.vue:829`, `:2994`, `:3027`). It is used in `client/components/aas/PropertyValue.vue:96`, `client/components/activity-history/ActivityHistory.vue:97`, `client/components/analytics/MetricQuery.vue:92`, `:99`, `:108`, `:116` and `client/components/digital-product-document/DigitalProductDocumentFilterBar.vue:77`.
- better-auth computes the session cookie's max age from the server clock (`better-auth@1.6.17: dist/api/routes/session.mjs:244`); the browser then drops the cookie on its own clock. Media responses are cached by the browser with `Cache-Control: private, max-age=31536000` (`main/media/presentation/media-response.ts:24`).

### 6.8 Timers

Timers measure elapsed real time and read no date. `setInterval` every 5 minutes for pending ip work (`main/traceability-events/application/services/traceability-events.application.service.ts:12`, `:42-45`); a 30 s wait for the database at startup (`main/identity/auth/auth.provider.ts:110-120`); a 60 s HTTP timeout (`main/templates/templates.module.ts:32`). `@nestjs/schedule` is not installed (`apps/main/package.json`).

### 6.9 Not inventoried

Log-line timestamps of the Nest `ConsoleLogger`, the HTTP `Date` response header, the `Date` header of mails sent with nodemailer, entry dates inside ZIP files written by archiver, and socket.io heartbeats. They exist; they were not traced.

### 6.10 Email templates

The 17 MJML templates under `apps/main/src/email/templates/` render no date and no expiry text. Their only placeholders are `firstName`, `organizationName`, `link`, `newEmail`, `currentEmail`, `previousEmail`, `guestRoleName`, `revokeUrl`, `logoUrl`, `actionText` and `text`. No Handlebars helper is registered (`apps/main/src/email/email.service.ts:21-32`, `:54-70`).

## 7. What expires or rolls over today

The map's reference fact "Nothing expires: no subscription and no publication expiry" holds for the product domain with one exception, the Quota period. Outside `apps/main/src/identity`, no code names a subscription, a validity period, a deadline or a retention time. What does lapse today, and who decides it:

| What lapses | After | Decided by |
|---|---|---|
| AI token Quota period | calendar month | open-dpp code: `policy.service.ts:63` (3.3) |
| Invitation | 48 hours | better-auth on accept, reject and list (6.3); open-dpp at `invitations.repository.ts:58`; the client at `ProfileInvitationsView.vue:16`; MongoDB deletes it (6.2) |
| Email Change Request | 1 hour | better-auth's verification link (6.3); MongoDB deletes the request one hour after `requestedAt` (6.2) |
| Revoke link | 24 hours | open-dpp code: `revoke-token.ts:32` (3.4) |
| Password reset link, sign-up verification link | 1 hour | better-auth (6.3) |
| Session | 7 days, sliding | better-auth (6.3); MongoDB deletes it (6.2); the browser drops the cookie (6.7) |
| API key | 30 to 365 days, or 28 days | better-auth (6.3) |
| OAuth access token, refresh token | 15 minutes; 7 days, sliding | jose and the OAuth Provider plugin (6.3, 6.4) |
| Rate-limit windows | 60 s to 1 hour | `@nestjs/throttler` and the API key plugin (6.3, 6.5) |
| Revoked guest access | at once | MongoDB deletes it at `revokedAt` (6.2). A live guest access never lapses |

## 8. The two lists

The ticket names the criteria: reads that take part in an expiry a Participant should be able to trigger by jumping forward, against audit trails and token and session validity, which must not move. The assignment below applies those criteria to the 77 uses; it is this file's reading, not a decision.

### 8.1 Would have to obey a Challenge Session's offset (6 uses)

| Use | Why |
|---|---|
| `main/policy/infrastructure/policy.service.ts:63` | Decides whether the Quota's period has ended. The only time rule of the product domain today. A jump into the next month sets the count to 0 |
| `main/policy/domain/quota.ts:85`, `:35` | Write `lastSetBack`, which the decision above compares with. If they do not follow the same clock as line 63, the comparison mixes two clocks |
| `main/identity/organizations/infrastructure/adapters/invitations.repository.ts:58` | Decides whether a pending invitation still counts |
| `client/view/profile/ProfileInvitationsView.vue:16` | Decides in the browser whether an invitation is shown as expired |
| `main/identity/organizations/domain/invitation.ts:54` | Computes an expiry that is never stored (3.3). Listed for completeness |

Three facts limit this list:

- The Quota belongs to an Organization, not to a session. It is read for a signed-in User, for an anonymous viewer chatting about a Passport and by a bulk-import run that may have been resumed at startup (3.3). Only the first of these has a session.
- Invitation expiry is also decided by better-auth and by a TTL index (section 7). Neither takes a time from open-dpp code.
- The expiries the map names as the purpose, "an expired subscription or an expired publication", do not exist. Their reads will be written with the feature.

### 8.2 Must never shift (65 uses)

**Audit trail: 45 uses**, all of 3.1 and 3.2. They record when something happened: creation and change of Passports, Templates, Permalinks, presentation configurations, media, AI configurations, bulk-import configs and runs; every activity of the activity history; traceability events; page views; acceptance of the terms at sign-up (`termsAcceptedAt`); when a migration was applied; membership and guest-access changes. Three of them cannot belong to a session at all, because they run at startup: `applied-migration.ts:11`, the migration script and `trusted-client-upsert.ts:87`.

Two audit timestamps are also what a TTL index counts from: `requestedAt` of an Email Change Request and `revokedAt` of a guest access (6.2).

**Tokens and sessions: 3 uses**, all of 3.4, plus everything in 6.3 to 6.5: session expiry and refresh, verification and reset links, API key expiry and rate limit, OAuth access and refresh tokens, throttler windows. These reads are inside better-auth, jose and `@nestjs/throttler` and use the process's `Date`; the TTL deletions use the database; the cookie uses the browser.

**Diagnostics and mechanics: 17 uses.** Request and chat durations (4, in 3.7), the session object's id (1, in 3.7), chat message ids in the client (5, in section 4), error-response timestamps (2 in 3.5, 5 in section 5).

### 8.3 Neither list: "now" that is shown or sent (6 uses)

| Use | What it does |
|---|---|
| `client/composables/activity-history.ts:35`, `client/components/activity-history/EditorActivityHistory.vue:121` | Ask the backend for activities from one month ago until now |
| `client/components/analytics/MetricQuery.vue:51` | Asks for page views of the current day, week, month or year |
| `main/activity-history/infrastructure/activity.repository.ts:54` | Reads activities up to now when the caller sends no period |
| `client/composables/registry-export.ts:33`, `main/passports/presentation/registry-export-zip.writer.ts:20` | Put today's date into a download name |

These decide no expiry and record nothing. They matter because each compares "now" with stored audit timestamps:

- The activity history filters `createdAt` between the two instants the client sends (`main/activity-history/infrastructure/activity.repository.ts:59-64`). A client "now" more than a month ahead of the stored `createdAt` values leaves the default view empty. A stored `createdAt` ahead of the reader's "now" is cut off by the upper bound.
- Analytics buckets page views by their stored `date` inside the range the client sends (`main/analytics/presentation/passport-metric.controller.ts:63-78`).
- The PrimeVue DatePicker marks "today" from the browser's `Date` (6.7), next to these ranges.
- Lists show stored `createdAt` and `updatedAt` as they are (`client/components/digital-product-document/DigitalProductDocumentTable.vue:73`, `:80`; `client/components/activity-history/ActivityHistory.vue:110`).
- Order depends on stored `createdAt`: pages (3.6), the Permalink that becomes official when the Official Permalink is deleted ("the newest remaining one", `CONTEXT.md`, entry "Official Permalink"), and a session's active Organization (`main/identity/organizations/infrastructure/active-organization-gate.ts:32-35`).

## 9. Issue #1200, "Use Temporal for date display and date math"

**What it plans** ([issue](https://github.com/open-dpp/open-dpp/issues/1200), opened 2026-11-21): replace dayjs and hand-written millisecond math with Temporal; "Keep `Date` at the edges (Mongoose, DTOs) and use Temporal for display and calculations." Six steps: (1) research whether native Temporal is enough for the browser target and Node 26; (2) a client helper in `apps/client/src/lib/` that formats dates with Temporal and the current locale; (3) use it in five client views; (4) replace the backend expiry math for session, invitation and API key with `Temporal.Instant.add()`; (5) rewrite the bucketing in `timeseries.ts` and remove dayjs from `apps/main`; (6) list the remaining client dayjs math in a follow-up issue.

**How far it is:** not started. The issue is open, with no assignee, label, milestone or comment. No pull request references it or mentions Temporal. None of the 88 remote branches that existed before this one has "temporal" or "1200" in its name. `main` contains no `Temporal.` and no Temporal polyfill in `pnpm-lock.yaml`. Its only timeline entries are the two cross-references from this map and this ticket.

**Does it create one place where time is read?** No.

- Its client helper formats a given date. Formatting is the group that reads no clock today (section 4).
- Of the files it names, three hold a backend read today: `apps/main/src/identity/auth/domain/session.ts:78`, `apps/main/src/identity/organizations/domain/invitation.ts:54` and `apps/main/src/lib/date-time.ts:2`. That is 3 of the 34 backend files with a direct read. On the client it names `ProfileInvitationsView.vue` (read at line 16) for step 3 and `activity-history.ts` (read at line 35) only for the follow-up issue. `api-keys.service.ts` and `timeseries.ts` read no clock.
- Step 4 rewrites how an expiry is computed from "now", not where "now" comes from. Two of its three targets compute a value that is never stored: the invitation's (3.3) and the per-request session object's (3.4).
- It names `lib/date-time.ts`, today's `DateTime.now()`, among the files to move to Temporal, without saying what becomes of the helper.
- Temporal brings its own way to read the clock: `Temporal.Now.instant()` "gets the current exact system time" [TEMPORAL-NOW]. The page names no way to replace that clock. After #1200 a file could read time through `Date` or through `Temporal.Now`.

Node 26 enables Temporal: "The Temporal API is now enabled by default in Node.js 26." [NODE-26] The repo requires Node `>=26.13.1` (`package.json:56-57`) and builds on `node:26.13.1-slim` (`Dockerfile:1`, `:30`).

**Line drift:** two of the issue's references have moved on `main`: `AdminUsersList.vue:50` is now line 52, `BulkImportListView.vue:173` is now line 201.

## 10. Carrying a per-request value to every place that reads time

Versions: `@nestjs/core` and `@nestjs/common` `^12.6.3`, locked at 12.6.3 (`apps/main/package.json`, `pnpm-lock.yaml`); Node `>=26.13.1`. `AsyncLocalStorage`, `node:async_hooks`, `nestjs-cls` and `Scope.REQUEST` occur in no tracked file of the repo.

### 10.1 Node: `AsyncLocalStorage`

From the Node 26 documentation [NODE-ALS]:

- Stable ("Stability: 2 - Stable"; "AsyncLocalStorage is now Stable" since v16.4.0). "These classes are used to associate state and propagate it throughout callbacks and promise chains. They allow storing data throughout the lifetime of a web request or any other asynchronous duration."
- `run(store, callback)`: "Runs a function synchronously within a context and returns its return value. The store is not accessible outside of the callback function. The store is accessible to any asynchronous operations created within the callback." The page's example reads the store inside a `setTimeout` started within `run`.
- `getStore()`: "If called outside of an asynchronous context initialized by calling `asyncLocalStorage.run()` or `asyncLocalStorage.enterWith()`, it returns `undefined`."
- `new AsyncLocalStorage({ defaultValue })`, since v24.0.0: "The default value to be used when no store is provided."
- `enterWith(store)` is "Stability: 1 - Experimental": "Transitions into the context for the remainder of the current synchronous execution and then persists the store through any following asynchronous calls." "That is why `run()` should be preferred over `enterWith()` unless there are strong reasons to use the latter method."
- Context loss: "In most cases, `AsyncLocalStorage` works without issues. In rare situations, the current store is lost in one of the asynchronous operations." For callback-based APIs and custom thenables the page points to `AsyncResource`.
- Event emitters: "Event listeners triggered by an `EventEmitter` may be run in a different execution context than the one that was active when `eventEmitter.on()` was called."

A store is read with a plain function call, so code without dependency injection can read it. That matters for the 34 uses in `domain/` classes (section 2).

### 10.2 NestJS

From the NestJS documentation, which describes version 12:

- "The NestJS core framework doesn't provide a built-in abstraction for `AsyncLocalStorage`". The recipe wraps `next()` in `als.run(store, ...)` in a middleware: "Since middleware is the first thing a request hits, this makes the `store` available in all enhancers and the rest of the system." It warns that the technique "inherently obscures the code flow (by creating implicit context)". [NEST-ALS]
- The same page names two ready-made options: `nestjs-cls`, "a third-party package … not managed by the NestJS core team", and `@nestjs/observe`, whose SDK "already maintains an `AsyncLocalStorage` store for every request, job, and message it instruments". [NEST-ALS] open-dpp does not depend on `@nestjs/observe` (`apps/main/package.json`).
- Order in a request: middleware, guards, interceptors, pipes, controller, service, interceptors, exception filters. Globally bound middleware, "such as middleware bound with `app.use()`", runs first. [NEST-LIFECYCLE]
- Request-scoped providers are the built-in alternative: "A new instance of the provider is created exclusively for each incoming request." "The `REQUEST` scope bubbles up the injection chain. A controller that depends on a request-scoped provider is itself request-scoped." "Request-scoped providers affect application performance." The page itself points to the other mechanism: "Many providers are request-scoped only to read a value that belongs to the current request: the authenticated user, the tenant, or a locale. For that, a per-request store based on `AsyncLocalStorage` keeps every provider a singleton and works the same way in HTTP handlers, microservice message handlers, and queue jobs." [NEST-SCOPES]
- WebSockets: "Global guards registered with `app.useGlobalGuards()` or the `APP_GUARD` token apply to gateways as well." [NEST-WS-GUARDS] "Starting with NestJS v12, gateways support request-scoped providers. Nest creates a new instance of every request-scoped dependency per connected socket." [NEST-GATEWAYS]

### 10.3 `nestjs-cls`

Version 7.1.0 is the latest; its peer range is `@nestjs/core` and `@nestjs/common` `>= 10 < 13`, Node `>= 22` [CLS-PKG]. From its documentation:

- "A continuation-local storage module compatible with NestJS's dependency injection based on Node's AsyncLocalStorage." Among its listed use cases: "Using 'request' context in cases where actual REQUEST-scoped providers are not supported (passport strategies, cron controllers, websocket gateways, queue consumers, ...)". [CLS-INTRO]
- Three ways to open the context for a request: `ClsMiddleware` (its page "applies only if you use a HTTP transport (REST or GraphQL)" [CLS-MIDDLEWARE]), `ClsGuard`, `ClsInterceptor`. "The context will be initialized by the first one that the request passes through." [CLS-SETUP]
- Which works where [CLS-COMPAT]:

  | | REST | WebSockets |
  |---|---|---|
  | `ClsMiddleware` | yes | no |
  | `ClsGuard` (uses `enterWith`) | yes | yes |
  | `ClsInterceptor` (context not available in guards and exception filters) | yes | yes |

- "If you bind the middleware using `app.use()`, it will not respect middleware settings passed to `ClsModule.forRoot()`". With API versioning, "the automatic mounting of the `ClsMiddleware` does not work and it needs to be mounted manually" [CLS-MIDDLEWARE], [CLS-COMPAT]. open-dpp enables URI versioning (`apps/main/src/main.ts:130-134`).
- The interceptor runs after guards: "using this method makes CLS **unavailable in Guards**". [CLS-INTERCEPTOR]
- The guard uses `enterWith`; the security page adds: "Since **Node.js 24+**, `enterWith` was fixed in Node.js 24 and no longer leaks context." [CLS-SECURITY]
- WebSockets: "_Websocket Gateways_ don't respect globally bound enhancers, therefore it is required to bind the `ClsGuard` or `ClsInterceptor` manually on the `WebsocketGateway`." [CLS-COMPAT] This contradicts the NestJS 12 statement quoted in 10.2 and the comments in open-dpp's guards (`apps/main/src/identity/auth/infrastructure/guards/auth.guard.ts:75-76`, `apps/main/src/policy/presentation/policy.guard.ts:24`). Which of the two holds for `nestjs-cls` 7.1 on NestJS 12 was not tested.
- Outside a request: "you as the the developer are responsible for wrapping the execution with `ClsService#run`, or using the `@UseCls` decorator", for "a Cron job, while consuming a Queue, during the application bootstrap or in CLI apps". [CLS-OUTSIDE]
- The store is reachable without injection: `ClsServiceManager.getClsService()` [CLS-COMPAT].

### 10.4 What a request carries today

- `AuthGuard` and `PolicyGuard` are the two global guards (`apps/main/src/app.module.ts:86-93`).
- `AuthGuard.canActivate` handles HTTP only and returns `true` for any other context (`auth.guard.ts:77-79`). It sets `request.correlationId` (line 81), then `request.session` and `request.user` (lines 147-148), then `request.member` when the organization header is present (lines 217-231). It does this for anonymous and optional routes too, before it looks at `PUBLIC` or `OPTIONAL` (lines 84-92).
- The session comes from one of three credentials: an API key, a Trusted Client access token, or the browser cookie through `auth.api.getSession` (`auth.guard.ts:152-164`, `apps/main/src/identity/auth/application/services/sessions.service.ts:44-52`). better-auth's expiry check (6.3) runs inside that call. The guard therefore learns which session a request belongs to only after the session's validity has been decided.
- Controllers read the values through parameter decorators (`apps/main/src/identity/auth/presentation/decorators/auth-session.decorator.ts:10-15`). Services and domain classes do not receive the request.
- better-auth's own endpoints go through a Nest controller, so the guard runs before them (`apps/main/src/identity/auth/presentation/auth.controller.ts:18-50`).
- Before any guard, two Express middlewares run for every request, bound with `app.use` in `apps/main/src/main.ts:71-72`. The logger middleware reads the clock there and again in a `res.on("finish")` callback (`apps/main/src/common/middleware/logger.middleware.ts:30-35`).

### 10.5 Code that reads time outside a request, or apart from the request's handler

| Code path | Where | Time reads it reaches |
|---|---|---|
| Startup: migrations | `MigrationRunnerService.onApplicationBootstrap` (`main/migrations/application/services/migration-runner.service.ts:29-31`, `:64`) | `applied-migration.ts:11`; `set-official-permalinks.ts:250`; `Permalink.create` in that script (line 268) |
| Startup: policies | `PolicyInitializerService.onApplicationBootstrap` (`main/policy/infrastructure/policy-initializer.service.ts:14-31`) | `quota.ts:35` for every Organization that has no Quota yet (`main/policy/application/services/policy-management.service.ts:16-27`) |
| Startup: auth | the `AuthProvider` factory (`main/identity/auth/auth.provider.ts:370-371`) | `trusted-client-upsert.ts:87`; better-auth when it seeds the admin |
| Startup and timer: pending ip work | `TraceabilityEventsApplicationService.onApplicationBootstrap` runs once and then every 5 minutes (`main/traceability-events/application/services/traceability-events.application.service.ts:40-48`) | no direct read; it deletes pending records |
| Bulk-import runs | Resumed at startup (`main/bulk-import/application/services/bulk-import-run.service.ts:38-50`), and started from a request without being awaited: "the caller gets the pending run back immediately" (`:79-82`) | `bulk-import-run.ts:142`, `:169`, `:180`; `Passport.create` and the activities of each row (`:238`); the Quota and Limits (`:264`) |
| socket.io chat | `ChatGateway.handleMessage` (`main/ai/presentation/chat.gateway.ts:19-39`). `WebsocketAuthGuard` reads the handshake cookie and sets `client.data.user` only (`main/identity/auth/infrastructure/guards/websocket-auth.guard.ts:26-46`). No session, member or correlation id is attached, and the caller may be anonymous | `chat.gateway.ts:40`, `:59`; the Quota through `chat.service.ts:63`, `:129` |
| Domain event (inside a request, in a listener) | `organization.created` is emitted inside a request (`main/identity/organizations/application/services/organizations.service.ts:75`) and handled by `OrganizationCreatedListener` (`main/templates/application/listeners/organization-created.listener.ts:15-25`), which imports the official Templates | `Template.create` (`template.ts:57`) and what the import writes |
| Other startup hooks | `EmailService`, `PermalinkRepository`, the two registry initializers (`main/email/email.service.ts:72-74`, `main/permalink/infrastructure/permalink.repository.ts:52-55`, `main/aas/presentation/submodel-registry-initializer.ts:7`, `main/activity-history/presentation/activity-registry-initializer.ts:7`) | none |

A bulk-import run that a request started keeps running after the response. By the Node documentation quoted in 10.1 its asynchronous operations were "created within the callback" if the request ran inside `run`; the same run resumed at startup has no such context.

## 11. Not established

- Whether `nestjs-cls` 7.1 needs its guard or interceptor bound by hand on a gateway under NestJS 12 (10.3). Not tested.
- Whether an `AsyncLocalStorage` store survives every asynchronous hop in open-dpp's stack: Mongoose 9 and the MongoDB driver, better-auth's handler and its database hooks (`auth.provider.ts:277-315`), the event emitter, socket.io, LangChain streams. Node's documentation says loss is rare and names callback APIs and custom thenables as causes; nothing was run.
- Where better-auth reads the clock for verification links, password reset links and refresh tokens (6.3). The option values are cited; the reads were not traced line by line.
- Whether the four TTL indexes exist in a deployed database. Three are declared on schemas the app registers with Mongoose; the fourth is built by a migration (6.2). No database was inspected.
- The library reads of 6.9.
- `apps/e2e` and anything outside the three source trees are out of scope.

## 12. Found on the way

- **An invitation lasts 48 hours, not 7 days.** `Invitation.create` computes seven days (`apps/main/src/identity/organizations/domain/invitation.ts:51-56`), but the repository hands better-auth only email, role and organization, and better-auth applies its 48-hour default (3.3).
- **An AI configuration's `updatedAt` is the time it was loaded**, not the stored value (`apps/main/src/ai/ai-configuration/infrastructure/ai-configuration.service.ts:27`).
- **The Quota's month boundary follows the server's local time zone**: `needsReset` uses `getFullYear`, `getMonth` and `getDate` (`apps/main/src/policy/domain/quota.ts:62-66`).
- **`SessionMapper.toPersistence` has no caller outside its spec** (3.2).

## Sources

| Tag | Source |
|---|---|
| [NODE-ALS] | Node.js v26 documentation, "Asynchronous context tracking": https://nodejs.org/docs/latest-v26.x/api/async_context.html (source: https://github.com/nodejs/node/blob/dcdf9ef862e2b850c3d1da9857754fe3cd0394a5/doc/api/async_context.md) |
| [NODE-26] | Node.js 26.0.0 release notes: https://nodejs.org/en/blog/release/v26.0.0 |
| [NEST-ALS] | NestJS documentation, recipe "Async Local Storage": https://docs.nestjs.com/recipes/async-local-storage (source: https://github.com/nestjs/docs.nestjs.com/blob/e7c9203518d46a3be310bfdc0b21a222b0ff9589/content/recipes/async-local-storage.md) |
| [NEST-SCOPES] | NestJS documentation, "Injection scopes": https://docs.nestjs.com/fundamentals/injection-scopes (source: `content/fundamentals/provider-scopes.md` at the same commit) |
| [NEST-LIFECYCLE] | NestJS documentation, "Request lifecycle": https://docs.nestjs.com/faq/request-lifecycle (source: `content/faq/request-lifecycle.md` at the same commit) |
| [NEST-WS-GUARDS] | NestJS documentation, WebSockets, "Guards": https://docs.nestjs.com/websockets/guards (source: `content/websockets/guards.md` at the same commit) |
| [NEST-GATEWAYS] | NestJS documentation, WebSockets, "Gateways", section "Request-scoped gateways": https://docs.nestjs.com/websockets/gateways (source: `content/websockets/gateways.md` at the same commit) |
| [CLS-INTRO] | nestjs-cls documentation, "Introduction": https://papooch.github.io/nestjs-cls/ (source: https://github.com/Papooch/nestjs-cls/blob/b1680be34d4fd5941d50f0f9bb3f215a4f2229f6/docs/docs/01_introduction/index.md) |
| [CLS-SETUP] | nestjs-cls documentation, "Setting up the CLS context": `docs/docs/02_setting-up-cls-context/index.md` at the same commit |
| [CLS-MIDDLEWARE] | nestjs-cls documentation, "Using a Middleware": `docs/docs/02_setting-up-cls-context/01_using-a-middleware.md` at the same commit |
| [CLS-INTERCEPTOR] | nestjs-cls documentation, "Using an Interceptor": `docs/docs/02_setting-up-cls-context/03_using-an-interceptor.md` at the same commit |
| [CLS-OUTSIDE] | nestjs-cls documentation, "Usage outside of web request": `docs/docs/03_features-and-use-cases/04_usage-outside-of-web-request.md` at the same commit |
| [CLS-SECURITY] | nestjs-cls documentation, "Security": `docs/docs/05_considerations/01_security.md` at the same commit |
| [CLS-COMPAT] | nestjs-cls documentation, "Compatibility": https://github.com/Papooch/nestjs-cls/blob/b1680be34d4fd5941d50f0f9bb3f215a4f2229f6/docs/docs/05_considerations/02_compatibility.md |
| [CLS-PKG] | nestjs-cls 7.1.0 package manifest: https://registry.npmjs.org/nestjs-cls/latest |
| [MONGOOSE-GUIDE] | Mongoose 9.7.0 guide, "option: timestamps": https://github.com/Automattic/mongoose/blob/9.7.0/docs/guide.md (published at https://mongoosejs.com/docs/guide.html#timestamps) |
| [MONGO-TTL] | MongoDB manual, "TTL Indexes": https://www.mongodb.com/docs/manual/core/index-ttl/ |
| [MONGO-EXPIRE] | MongoDB manual, "Expire Data from Collections by Setting TTL", section "Expire Documents at a Specific Clock Time": https://www.mongodb.com/docs/manual/tutorial/expire-data/ |
| [BA-SESSION] | better-auth documentation, "Session Management": https://www.better-auth.com/docs/concepts/session-management |
| [JOSE] | jose documentation, `JWTVerifyOptions`: https://github.com/panva/jose/blob/main/docs/jwt/verify/interfaces/JWTVerifyOptions.md |
| [TEMPORAL-NOW] | TC39 Temporal documentation, `Temporal.Now`: https://tc39.es/proposal-temporal/docs/now.html |

Published packages read for line citations, at the versions in `pnpm-lock.yaml`: `better-auth@1.6.17`, `@better-auth/core@1.6.17`, `@better-auth/api-key@1.6.17`, `@better-auth/oauth-provider@1.6.17`, `mongoose@9.7.0`, `@nestjs/throttler@6.8.0`, `dayjs@1.11.23`, `primevue@4.5.5`.
