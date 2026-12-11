# Task completion signals: what open-dpp records when a User acts

Research for [What open-dpp records when a User acts](https://github.com/open-dpp/open-dpp/issues/1418), part of the map [Wayfinder: Challenge Mode, a research instrument for moderated usability interviews](https://github.com/open-dpp/open-dpp/issues/1413). Researched 2026-12-11. Throwaway branch `research/task-completion-signals`, never merged.

The question: what does open-dpp leave behind when a User acts, that an evaluator could read to decide that a Task is done? This file states what exists. It recommends no mechanism; that is the decision ticket's job.

Every `path:line` refers to `main` at commit `f3d1d90e4` (2026-12-10). Paths are relative to the repository root. A file named without its directory was named in full earlier in the same section, or its name is unique in the repository; a bare `:123` continues the file named just before it. "better-auth" means version 1.6.17, the one `pnpm-lock.yaml` pins; its line numbers refer to the published `dist` files of that version.

## Answer in brief

Three kinds of signal exist on `main`, and they cover the ten actions very unevenly.

1. **Domain events.** There is exactly one: `organization.created`. It carries the Organization id and nothing else. No other action emits an event.
2. **Activity-history entries.** They exist only for changes to the data and structure of a Passport or Template. Each entry names the acting User. Publishing has an activity type, but no entry is ever written for it (open bug [#1032](https://github.com/open-dpp/open-dpp/issues/1032), confirmed again for this report).
3. **Persisted state.** Every action except downloading a Data Carrier leaves state in the database. Most of it is keyed by Organization and does not say which User acted. For inviting a Member and for opening the public view, no existing repository method asks the question a Task would ask.

Two actions leave nothing usable on the server: **downloading a Data Carrier** (nothing is stored, and the same request also draws the code on screen) and, with a caveat, **opening the public view** (a page-view row is stored, but it does not say who looked, and it is also written when a Member previews a draft).

The `policy` module is the existing precedent for evaluating something per Organization: it asks other modules' repositories for a count at the moment of the question and stores nothing (section 3). The page-view analytics identify an Organization and a Passport, never the viewer (section 4).

### Action × signal kinds

| Action | Domain event | Activity-history entry | Persisted state that proves it | Read by (existing method) |
|---|---|---|---|---|
| Sign up | none | none | `user` document (`createdAt`, `emailVerified: false`) | `UsersRepository.findOneById`, `findOneByEmail`, `existsById` |
| Verify the email address | none | none | `user.emailVerified = true` | `UsersRepository.findOneById(id).emailVerified` |
| Create an Organization | **`organization.created`** `{ organizationId }` | none | `organization` document; `member` document with role `owner` and the creator's `userId` | `MembersRepository.findByUserId`, `OrganizationsRepository.findOneById` |
| Invite a Member | none | none | `invitation` document (`email`, `inviterId`, `organizationId`, `status: "pending"`); MongoDB deletes it when it expires | `InvitationsRepository.findByEmail`, `findOneUnexpiredByEmailAndOrganization`. No finder by Organization or inviter |
| Create a Passport from a Template | none | none | `passports` document with `organizationId` and a non-null `templateId` | `PassportRepository.findAllByOrganizationId(orgId, { filter: { templateIds } })`, `countByOrganizationId` |
| Edit Passport data | none | **yes**: `SubmodelElementValueModified`, `SubmodelValueModified`, `RowAdded`, `RowDeleted` (and the structure types while the Passport is fully editable); `aggregateId` = Passport id, `userId` = actor | New values in the `submodels` documents. No timestamp, no Organization id; the Passport's `updatedAt` does not move | `ActivityRepository.findByAggregateId(passportId, { filter, period })`. No finder by Organization or User |
| Publish a Passport | none | **none in practice**: type `DigitalProductDocumentStatusChanged` exists and is never stored ([#1032](https://github.com/open-dpp/open-dpp/issues/1032)) | `passports.lastStatusChange.currentStatus = "Published"`; `permalinks.publishedUrl` set and immutable | `PassportRepository.findAllByOrganizationId(orgId, { filter: { status: ["Published"] } })`, `PermalinkRepository.findAllByPassportId` |
| Open the public view | none | none | `passport_metrics` row (Organization id, Passport id, Template id, time, page URL). No viewer. Written by a second request of the page | `PassportMetricService.computeStatistic(orgId, query)`, `findAll()`. No finder "has this Passport been viewed" |
| Download a Data Carrier | none | none | **nothing** | nothing |
| Set Branding | none | none | `branding` document per Organization (`logo`, `primaryColor`, `permalinkBaseUrl`). No timestamp, no actor | `BrandingRepository.findOneByOrganizationId(orgId)` |

### What is available without touching existing modules

"Without touching" means: a new module imports the owning module, which already exports the repository or service, or registers a listener. No file of an existing module changes.

| Action | Domain event | Activity history | State query |
|---|---|---|---|
| Sign up | no | no | yes, by User id or email |
| Verify the email address | no | no | yes, by User id or email |
| Create an Organization | **yes** (`@OnEvent("organization.created")`; payload has no User id) | no | yes, by User id (`findByUserId`) or Organization id |
| Invite a Member | no | no | only when the invited email address is known; otherwise no |
| Create a Passport from a Template | no | no | yes, by Organization id |
| Edit Passport data | no | yes, per Passport id | no marker in state; only a comparison of values against a known baseline |
| Publish a Passport | no | no (never written) | yes, by Organization id |
| Open the public view | no | no | partly: a page-view row per Passport, anonymous, no fitting finder |
| Download a Data Carrier | no | no | no |
| Set Branding | no | no | yes, by Organization id |

### Who is recorded as the actor

| Store | Organization | User |
|---|---|---|
| `activities` | no (only the Passport or Template id) | `userId` |
| `member` | `organizationId` | `userId` |
| `invitation` | `organizationId` | `inviterId` |
| `passports`, `templates`, `permalinks`, `branding`, `submodels` | `organizationId` (not on `submodels`) | none |
| `passport_metrics` | `source.organizationId` | none |
| `organization.created` event | `organizationId` | none |

`passports`, `permalinks` and `branding` documents carry no User id at all (`apps/main/src/passports/infrastructure/passport.schema.ts:23-59`, `apps/main/src/permalink/infrastructure/permalink.schema.ts:14-61`, `apps/main/src/branding/infrastructure/branding.schema.ts:10-30`).

## Sources and method

- Source code of `open-dpp/open-dpp` on `main` at `f3d1d90e4`, read file by file from controller to persistence.
- better-auth 1.6.17 `dist` (the version in `pnpm-lock.yaml`), for what its endpoints and hooks do: `dist/api/routes/sign-up.mjs`, `dist/api/routes/email-verification.mjs`, `dist/db/internal-adapter.mjs`, and `crud-org.mjs`, `crud-invites.mjs` and `adapter.mjs` under `dist/plugins/organization/`.
- Five claims were checked by running a throwaway Vitest spec against the in-memory MongoDB replica set the backend tests use (see the appendix). The spec is not part of this branch.
- Searches that returned nothing were run again with a pattern known to hit, so an empty result is a real absence.

## 1. The signal kinds on main

### 1.1 Domain events

`@nestjs/event-emitter` is installed and registered once, in-process (`apps/main/src/app.module.ts:42`).

- **One event exists.** `ORGANIZATION_CREATED_EVENT = "organization.created"`, class `OrganizationCreatedEvent` with the single field `organizationId` (`apps/main/src/identity/organizations/domain/events/organization-created.event.ts:1-9`).
- **One place emits it.** `OrganizationsService.createOrganization`, after the Organization is stored and its default policies are seeded (`apps/main/src/identity/organizations/application/services/organizations.service.ts:75-78`). It is the only `eventEmitter.emit(` in `apps/main/src`. The other `.emit(` calls are Socket.IO messages of the AI chat (`apps/main/src/ai/presentation/chat.gateway.ts:58-73`).
- **One listener exists.** `OrganizationCreatedListener` in the templates module imports the official Templates into the new Organization (`apps/main/src/templates/application/listeners/organization-created.listener.ts:15-25`, registered in `apps/main/src/templates/templates.module.ts:45`). It is the only `@OnEvent` in the backend.
- The event is not stored and not replayed. `emit` does not wait for the asynchronous listener, and the listener swallows its own errors (`organization-created.listener.ts:17-24`).
- The event does not say which User created the Organization.

### 1.2 `EnvironmentServiceEventBus` (AAS module)

This is not a domain-event bus. It is a small object created anew inside single methods of `EnvironmentService` to carry two kinds of structural change to observers within the same request and transaction:

- It knows two event shapes, `DeleteSubmodelBaseEvent { pathToDelete }` and `MoveSubmodelBaseEvent { oldPath, newPath }` (`apps/main/src/aas/presentation/event-bus/submodel-base-events.ts:3-9`).
- Events are queued with `publishDeleteEvent` / `publishMoveEvent` and delivered by `notify(options)` inside the transaction (`apps/main/src/aas/presentation/event-bus/environment-service-event-bus.ts:21-39`).
- Observers are passed in per call, not registered globally: `SecurityDeletionObserver`, `PresentationDeletionObserver` (`apps/main/src/aas/presentation/event-bus/delete-submodel-base-observer.ts:11-46`), `SecurityMoveObserver`, `PresentationMoveObserver` (`apps/main/src/aas/presentation/event-bus/move-submodel-base-observer.ts:11-47`). They remove or move access policies and presentation settings for the affected path.
- It is created in seven methods (`apps/main/src/aas/presentation/environment.service.ts:451`, `731`, `913`, `1058`, `1114`, `1166`, `1258`): deleting or moving an element, deleting a column or row, and the column-group operations.
- Nothing outside these calls can subscribe. It fires for none of the ten actions except structural edits (delete, move), never for a value edit, creation or publication.

### 1.3 Activity history

**What it is.** One MongoDB collection, `activities` (`apps/main/src/activity-history/infrastructure/activity.schema.ts:10-50`), owned by the `activity-history` module, which exports only `ActivityRepository` (`apps/main/src/activity-history/activity-history.module.ts:16-17`).

**What is stored per entry** (`activity.schema.ts:19-44`; header built in `apps/main/src/activity-history/domain/activities/activity-header.ts:32-50`):

| Field | Meaning |
|---|---|
| `_id` | random UUID of the entry |
| `aggregateId` | id of the Passport or Template that was changed (`apps/main/src/activity-history/domain/activities/shared.activity.ts:25-38`) |
| `correlationId` | the request's `x-correlation-id`, taken from the caller or generated (`apps/main/src/common/middleware/correlation-id.middleware.ts:15-21`). A bulk import uses the id of its run instead (`apps/main/src/bulk-import/application/services/bulk-import-run.service.ts:210-215`) |
| `createdAt` | `new Date()` when the entry is built |
| `type` | one of the activity types below |
| `userId` | the authenticated User: `request.user.id` (`apps/main/src/identity/auth/presentation/decorators/user-id.decorator.ts:5-10`), whether the request came with a session cookie, an API key or an access token |
| `version`, `exportVersion`, `_schemaVersion` | format versions |
| `payload` | `{ changes: ChangeEvent[] }` plus `submodelId` and/or `aasId`, depending on the type (`apps/main/src/activity-history/domain/activities/submodel-activities.shared.ts:6-70`, `aas-activities.shared.ts:6-38`) |

There is no `organizationId` on an entry. Indexes: `{ aggregateId, createdAt }` and `{ type, createdAt }` (`activity.schema.ts:48-50`).

**What a change looks like.** Each element of `payload.changes` has a `type` from a second list, the change-event types (`apps/main/src/activity-history/domain/change-events/change-event-types.ts:3-33`), and most have the `path` of the element inside the Passport, written as idShorts joined by dots:

- values: `PropertyValueChanged` (`valueType`, `path`, `oldValue`, `newValue`; `apps/main/src/activity-history/domain/change-events/property-value-changed.ts:45-53`), `FileValueChanged`, `ReferenceElementChanged`;
- texts: `DisplayNameChanged`, `DescriptionChanged`;
- table rows and columns: `RowAdded`, `RowDeleted`, `ColumnAdded`, `ColumnDeleted`, `ColumnAddedToGroup`, `ColumnDeletedFromGroup`, `ColumnModifiedInGroup`, `ColumnMovedToGroup`;
- structure: `SubmodelAdded`, `SubmodelDeleted`, `SubmodelMoved`, `AddedSubmodelToEnv`, `DeletedSubmodelFromEnv`, `SubmodelReferenceAdded`, `SubmodelReferenceDeleted`, `SubmodelElementAdded`, `SubmodelElementDeleted`, `SubmodelElementMoved`;
- access rules: `PolicyAdded`, `PolicyModified`, `PolicyDeleted`;
- other: `DefaultThumbnailsModified`, `DigitalProductDocumentStatusChanged` (`oldValue`, `newValue`), and the legacy `PassportEditingModeChanged`.

A stored entry for one changed value, as written by the probe in the appendix:

```json
{
  "_id": "d9e21fd2-3cd5-4209-aef6-bfdcbe7e5723",
  "aggregateId": "e081b5e4-55d5-4b27-a6d5-3818555f9b71",
  "correlationId": "a4580769-2646-43d4-97c7-2f3bd1414008",
  "createdAt": "2026-12-11T08:10:11.560Z",
  "type": "SubmodelElementValueModified",
  "userId": "371504f3-c259-4063-a866-6c785a062298",
  "version": "1.0.0",
  "exportVersion": "6.0",
  "payload": {
    "submodelId": "c2f75233-c786-4e3b-a808-8c9b5fd5ec93",
    "changes": [
      { "type": "PropertyValueChanged", "valueType": "String", "path": "nameplate.ManufacturerName", "oldValue": "old", "newValue": "new" }
    ]
  }
}
```

**Every activity type and where it is produced.** The types are listed in `apps/main/src/activity-history/domain/activities/activity-types.ts:3-28`. All but the last two rows are produced in `apps/main/src/aas/presentation/environment.service.ts` (ES). The endpoint column gives the Passport route and its line in `apps/main/src/passports/presentation/passport.controller.ts`; the Template controller exposes the same routes under `/templates`. All routes sit under `/api/v1` or `/api/v2` (`apps/main/src/main.ts:119-134`).

| Activity type | Produced in | Endpoint |
|---|---|---|
| `SubmodelValueModified` | ES `modifyValueOfSubmodelHelper` `:1462` | `PATCH /passports/:id/submodels/:submodelId/$value` (`:503`); bulk import |
| `SubmodelElementValueModified` | ES `modifyValueOfSubmodelElement` `:693` | `PATCH …/submodel-elements/:idShortPath/$value` (`:954`) |
| `RowAdded` | ES `addRow` `:1220` | `POST …/submodel-elements/:idShortPath/rows` (`:830`) |
| `RowDeleted` | ES `deleteRow` `:1269` | `DELETE …/rows/:idShortOfRow` (`:856`) |
| `SubmodelElementModified` | ES `modifySubmodelElement` `:651` | `PATCH …/submodel-elements/:idShortPath` (`:928`) |
| `SubmodelElementAdded` | ES `addSubmodelElement` `:559` | `POST …/submodel-elements` (`:882`), `POST …/submodel-elements/:idShortPath` (`:1034`) |
| `SubmodelElementDeleted` | ES `deleteSubmodelElement` `:458` | `DELETE …/submodel-elements/:idShortPath` (`:906`) |
| `SubmodelElementMoved` | ES `moveSubmodelElement` `:743`, `reorderColumn` `:874` | `POST …/move` (`:1060`), `POST …/columns/:idShortOfColumn/reorder` (`:631`) |
| `SubmodelAdded` | ES `addSubmodelToEnvironment` `:325` | `POST /passports/:id/submodels` (`:393`) |
| `SubmodelDeleted` | ES `deleteSubmodelFromEnvironment` `:380` | `DELETE /passports/:id/submodels/:submodelId` (`:435`) |
| `SubmodelModified` | ES `modifySubmodel` `:288` | `PATCH /passports/:id/submodels/:submodelId` (`:455`) |
| `SubmodelMoved` | ES `moveSubmodel` `:416` | `POST /passports/:id/submodels/:submodelId/move` (`:479`) |
| `AssetAdministrationShellModified` | ES `modifyAasShell` `:242` | `PATCH /passports/:id/shells/:aasId` (`:344`) |
| `PolicyDeleted` | ES `deletePolicyBySubjectAndObject` `:180` | `DELETE /passports/:id/security/policies` (`:415`) |
| `ColumnAdded`, `ColumnModified`, `ColumnDeleted` | ES `:790`, `:831`, `:923` | `…/columns` routes (`:575`, `:603`, `:661`) |
| `ColumnAddedToGroup`, `ColumnModifiedInGroup`, `ColumnDeletedFromGroup`, `ColumnMovedToGroup`, `ColumnGroupCreated` | ES `:969`, `:1017`, `:1070`, `:1124`, `:1176` | `…/groups` routes (`:687`, `:717`, `:747`, `:775`, `:803`) |
| `DigitalProductDocumentStatusChanged` | `PassportService.modifyPassportStatus` (`apps/main/src/passports/application/services/passport.service.ts:118`), `TemplateService.modifyTemplateStatus` (`apps/main/src/templates/application/template.service.ts:58`) | `PUT /passports/:id/status` (`:259`), `PUT /templates/:id/status`. **Built but never stored**, see below |
| `PassportEditingModeChanged` | nothing; kept so that old entries still load (`apps/main/src/activity-history/domain/activities/legacy/passport-editing-mode-changed.activity.ts:7-10`) | none |

An entry is only written when something actually changed: every producer checks `if (!activity.isNoop())` first (for example `environment.service.ts:704-706`).

**What it covers.** Only Passports and Templates. `aggregateId` is always the `digitalProductDocumentId` handed to `EnvironmentService`, and the service that hands it over, `DigitalProductDocumentService`, is built for these two types alone (`passport.service.ts:59-64`, `template.service.ts:36-41`). Nothing about Users, Organizations, Members, invitations, Permalinks, Data Carriers, Branding or public views enters the history. Creating a Passport writes no entry either (`passport.service.ts:164-207` contains no activity; probe D in the appendix found zero entries after creation).

**How it is queried.**

- `ActivityRepository.findByAggregateId(aggregateId, { pagination, period, ascending, filter: { activityType, path } })` (`apps/main/src/activity-history/infrastructure/activity.repository.ts:44-116`). `activityType` takes one type or a list. `path` matches `payload.changes.path` exactly, or as a prefix when written `sw:<prefix>` (`apps/main/src/activity-history/domain/regex-filter.ts:7-18`). The default page is 100 entries, newest first.
- `findOne(id)` and `findOneOrFail(id)` (`activity.repository.ts:118-124`).
- There is **no finder by Organization, by User or by type across aggregates**. `userId` is stored but not indexed.
- Over HTTP: `GET /passports/:id/activities` with `startDate`, `endDate`, `limit` (default 10), `cursor`, `type`, `path` (`passport.controller.ts:1112-1137`, `apps/main/src/digital-product-document/application/digital-product-document.service.ts:819-851`), and `GET /passports/:id/activities/download` as a ZIP (`passport.controller.ts:1139-1158`). The HTTP answer hides changes the reader may not see (`digital-product-document.service.ts:850`); the repository does not.

**Three limits that matter for a completion signal.**

1. **Publishing, archiving and restoring write no entry.** The status change is tracked through the Passport's `ChangeTracker`, which only records while tracking is switched on (`apps/main/src/activity-history/domain/change-tracker.ts:39-47`). `modifyPassportStatus` loads the Passport and changes its status without calling `withTracking()` (`passport.service.ts:111-123`), so the activity is empty and the `isNoop()` check drops it (`passport.service.ts:130-132`). Templates behave the same (`template.service.ts:51-68`). Probe A in the appendix: after a publish the Passport is `Published` and the `activities` collection holds no entry for it. This is the open bug [#1032](https://github.com/open-dpp/open-dpp/issues/1032).
2. **An entry is not proof that the change was saved.** `ActivityRepository.createMany(activities, options)` passes its options to `Array.prototype.map` instead of `insertMany` (`activity.repository.ts:32-42`), so the insert runs outside the caller's transaction. Probe C: an entry written inside a transaction that is then aborted stays in the collection. This is the open bug [#1309](https://github.com/open-dpp/open-dpp/issues/1309).
3. **The history dies with its Passport.** Deleting a draft Passport deletes its entries (`passport.service.ts:244`); the same holds for a Template (`template.service.ts:130`). Deleting a User leaves the entries, with the then meaningless `userId` (`apps/main/src/identity/users/application/services/user-deletion.service.ts:50-69` has no step for `activities`).

### 1.4 Other stores that look like event logs

- **Traceability events** (`traceability_events` collection, `apps/main/src/traceability-events/infrastructure/traceability-event.document.ts:17-69`). Stored events with `userId`, `organizationId` and `ip`. They are only written through `POST /dpp-events` with a body the caller supplies (`apps/main/src/traceability-events/presentation/traceability-events.controller.ts:20-26`). No backend code and no call in `apps/client` or `packages/api-client` creates one for any of the ten actions. They are supply-chain events about products, not a record of what Users do in open-dpp.
- **Passport metrics** (`passport_metrics`), see section 4.
- **Request log.** One log line per request with correlation id, method, path, status and duration, at debug level, to the console only (`apps/main/src/common/middleware/logger.middleware.ts:22-63`). Nothing is stored.
- No audit log, outbox or change stream exists in `apps/main/src`, and no scheduler; the only timer is the retry interval of the traceability events (`apps/main/src/traceability-events/application/services/traceability-events.application.service.ts:42`).

### 1.5 What every request already carries

These are the places where a signal could be attached without a per-endpoint change. None of them emits anything today.

- The global `AuthGuard` runs on every HTTP request and sets `request.session` (with `userId`), `request.user` and, except on `@AllowAnonymous()` routes, `request.member` when the `x-open-dpp-organization-id` header names an Organization the User belongs to (`apps/main/src/identity/auth/infrastructure/guards/auth.guard.ts:74-111`, `133-150`, `216-231`). It does this before it checks whether the route is public or optional, so a signed-in User is also known on `@OptionalAuth()` routes such as the public view.
- The global `PolicyGuard` runs after it (`apps/main/src/app.module.ts:86-93`) and stores the policy keys and Organization id on the request "for interceptor consumption" (`apps/main/src/policy/presentation/policy.guard.ts:58-60`). No interceptor reads them.
- There is **no global interceptor**. The only interceptors are file-upload ones on single routes.
- Every request has a correlation id (`correlation-id.middleware.ts:15-21`).
- The only channel from server to browser is the Socket.IO gateway of the AI chat (`apps/main/src/ai/presentation/chat.gateway.ts:20`). There is no other WebSocket gateway and no server-sent-events endpoint.

## 2. Each action in detail

### 2.1 Sign up

- **Endpoint.** `POST /api/v2/auth/sign-up/email`, called by the client through better-auth's client (`apps/client/src/view/auth/Signup.vue:94-108`). It lands in the catch-all `AuthController.handleBetterAuthPostRequest`, which refuses it while the instance setting `signupEnabled` is off and otherwise hands the request to better-auth (`apps/main/src/identity/auth/presentation/auth.controller.ts:18-40`).
- **Service.** None of open-dpp's. `UsersService.createUser` is the separate admin path `POST /users` (`apps/main/src/identity/users/presentation/users.controller.ts:68-75`).
- **Hooks that see it** (`apps/main/src/identity/auth/auth.provider.ts`):
  - `databaseHooks.user.create.before` (`:306-309`): checks the legal consent and fills the display name (`apps/main/src/identity/users/infrastructure/user-legal-consent-hook.ts:27-43`, `user-display-name-hook.ts:27-33`).
  - `emailVerification.sendVerificationEmail` (`:238-275`): sends the verification mail, because `sendOnSignUp` is `true` (`:236`).
  - `databaseHooks.session.create.before` and `.after` (`:278-300`): better-auth signs the new User in at once (`sign-up.mjs:161-162`, `:255`), so a session is created; the `after` hook writes `user.lastLoginAt` (`apps/main/src/identity/users/infrastructure/user-last-login-hook.ts:20-38`).
  - No `user.create.after` hook is registered.
- **Domain event / activity.** None.
- **State.** A `user` document: `email`, `emailVerified: false`, `createdAt`, `termsAcceptedAt`, `lastLoginAt` (`apps/main/src/identity/users/infrastructure/schemas/user.schema.ts:11-61`); an `account` document (`sign-up.mjs:235`) and a `session` document.
- **Query.** `UsersRepository.findOneById` (`apps/main/src/identity/users/infrastructure/adapters/users.repository.ts:58-75`), `existsById` (`:81-86`), `findOneByEmail` (`:95-99`). `UsersModule` exports the repository (`apps/main/src/identity/users/users.module.ts:37`). A new User belongs to no Organization, so there is nothing to query per Organization.
- **Nearest point for a signal.** A `databaseHooks.user.create.after` entry in `auth.provider.ts` next to the existing `before` hook (`:305-309`).

### 2.2 Verify the email address

- **Endpoint.** The link in the mail: `GET /api/v2/auth/verify-email?token=…`, handled by `AuthController.handleBetterAuthGetRequest` (`auth.controller.ts:42-50`) and then by better-auth. `POST /users/me/resend-verification-email` only sends the mail again (`users.controller.ts:151-161`).
- **What better-auth does.** It sets `emailVerified: true` through `internalAdapter.updateUserByEmail` (`email-verification.mjs:267`), which runs the `user.update` database hooks (`internal-adapter.mjs:517-524`).
- **Hooks that see it.** `databaseHooks.user.update.before` and `.after` (`auth.provider.ts:310-313`). Both are written for the email change flow and do nothing here: the `before` hook returns at once because the update has no `email` field (`apps/main/src/identity/email-change-requests/infrastructure/email-change-hooks.ts:78-81`), the `after` hook returns because no Email Change Request is pending (`:123-126`). better-auth also offers `emailVerification.afterEmailVerification` (`email-verification.mjs:268`); open-dpp does not configure it (`auth.provider.ts:235-276`).
- **Domain event / activity.** None.
- **State.** `user.emailVerified = true` (`user.schema.ts:19-20`). There is no "verified at" time.
- **Query.** `UsersRepository.findOneById(id)` returns the domain `User` with `emailVerified` (`apps/main/src/identity/users/domain/user.ts:50`).
- **Nearest point for a signal.** The existing `user.update.after` hook (`auth.provider.ts:312`), or the unused `afterEmailVerification` option.

### 2.3 Create an Organization

- **Endpoint.** `POST /api/v2/organizations` with `{ name }` (`apps/main/src/identity/organizations/presentation/organizations.controller.ts:56-71`; client: `apps/client/src/stores/organizations.ts:27-29`). better-auth's own `POST /organization/create` is blocked (`apps/main/src/identity/auth/presentation/blocked-better-auth-paths.ts:12-17`, `auth.controller.ts:30-34`), so this is the only way in.
- **Service.** `OrganizationsService.createOrganization` (`organizations.service.ts:45-82`): checks the instance setting `organizationCreationEnabled` (`:50-53`), calls `OrganizationsRepository.create(organization, session.userId)` (`:56-59`), seeds the default policies (`:64`) and emits the event (`:75-78`).
- **Persistence.** `OrganizationsRepository.create` calls better-auth's `createOrganization` with `userId: ownerId` (`apps/main/src/identity/organizations/infrastructure/adapters/organizations.repository.ts:26-40`). better-auth inserts the `organization` document and a `member` document with role `owner` for that User (`crud-org.mjs:83-100`).
- **Hook that sees it.** `organizationHooks.beforeCreateOrganization` (`auth.provider.ts:334-338`), which makes the id the slug. better-auth also offers `afterCreateOrganization` (`crud-org.mjs:137`); it is not configured.
- **Domain event.** `organization.created` with `{ organizationId }`, see 1.1.
- **Activity.** None.
- **State.** `organization` (`name`, `slug`, `createdAt`; `apps/main/src/identity/organizations/infrastructure/schemas/organization.schema.ts:7-26`), `member` (`userId`, `organizationId`, `role`, `createdAt`; `member.schema.ts:9-27`), one `limits` or `quotas` document per policy key (`apps/main/src/policy/application/services/policy-management.service.ts:16-40`), and, once the listener has run, the imported Templates. The listener fetches them from a GitHub repository at that moment (`apps/main/src/templates/infrastructure/official-template.repository.ts:22-45`); a failure is logged and the Organization then has no Templates.
- **Query.** Per User: `MembersRepository.findByUserId(userId)` (`apps/main/src/identity/organizations/infrastructure/adapters/members.repository.ts:84-90`). Per Organization: `findByOrganizationId`, `countByOrganizationId` (`:57-82`), `OrganizationsRepository.findOneById` (`organizations.repository.ts:60-64`). `OrganizationsModule` exports all three repositories (`apps/main/src/identity/organizations/organizations.module.ts:48-54`).
- **Note.** A `member` row with role `owner` says the User owns an Organization. It does not say they created it; the role can be given later (`organizations.controller.ts:162-170`).

### 2.4 Invite a Member

- **Endpoint.** `POST /api/v2/organizations/:id/invite` with `{ email }` (`organizations.controller.ts:115-130`; client: `apps/client/src/composables/member-invitation.ts:45`, `packages/api-client/src/dpp/organizations/organizations.namespace.ts:27-31`). The route is guarded by the Member limit (`@Policy(PolicyKeyList.ORGANIZATION_MEMBER_LIMIT)`, `:116`) and always invites with the role `member`.
- **Service.** `OrganizationsService.inviteMember` (`organizations.service.ts:146-172`): only an Owner or an instance admin may invite (`:153-164`); then `InvitationsRepository.save(invitation, headers)`.
- **Persistence.** `InvitationsRepository.save` calls better-auth's `createInvitation` with the request's session headers (`apps/main/src/identity/organizations/infrastructure/adapters/invitations.repository.ts:65-76`). better-auth inserts the `invitation` document with `status: "pending"`, `inviterId` = the session's User and an expiry of 48 hours, its default, since open-dpp sets none (`adapter.mjs:604-621`).
- **Hook that sees it.** `sendInvitationEmail` (`auth.provider.ts:339-360`), which receives the invitation id, email and Organization. better-auth's `organizationHooks.beforeCreateInvitation` and `afterCreateInvitation` exist (`crud-invites.mjs:207`, `:237`) and are not configured.
- **A second way in.** better-auth's own `POST /api/v2/auth/organization/invite-member` is not in the blocked list (`blocked-better-auth-paths.ts:12-17`), so by reading the code it is reachable and passes neither `OrganizationsService` nor the policy guard. Only a better-auth hook sees both ways. This was read, not executed.
- **Domain event / activity.** None.
- **State.** An `invitation` document: `email`, `inviterId`, `organizationId`, `role`, `status`, `createdAt`, `expiresAt` (`apps/main/src/identity/organizations/infrastructure/schemas/invitation.schema.ts:10-35`). A TTL index deletes it once `expiresAt` has passed, whatever its status (`:39-42`). So the proof disappears after 48 hours at the latest. Accepting the invitation sets `status: "accepted"` and adds a `member` document for the invited User (`crud-invites.mjs:287`, `:324`).
- **Query.** `InvitationsRepository.findByEmail(email)` (`invitations.repository.ts:44-47`), `findOneUnexpiredByEmailAndOrganization(email, organizationId)` (`:49-63`), `findOneById` (`:25-31`). **There is no finder by Organization or by inviter.** The client lists an Organization's invitations through better-auth's client, not through open-dpp's API (`apps/client/src/components/organizations/OrganizationMembersList.vue:43-44`).
- **Nearest point for a signal.** `OrganizationsService.inviteMember` after the save (`organizations.service.ts:171`) for the app's own route, or an `afterCreateInvitation` hook for both routes.

### 2.5 Create a Passport from a Template

- **Endpoint.** `POST /api/v2/passports` with `{ templateId }` (`passport.controller.ts:277-318`; client: `apps/client/src/composables/passports.ts:43-58`). Guarded by the Passport limit (`@Policy(PolicyKeyList.PASSPORT_CREATE_LIMIT)`, `:278`).
- **Service.** `PassportService.createPassportFromTemplate` (`passport.service.ts:138-158`): checks that the Template belongs to the Organization and is not archived, copies its environment (`environment.service.ts:1397-1429`), then `createAndPersistPassport` (`:164-207`). A Passport made from a published Template gets `editingMode: "DataOnly"`, one from a draft Template `"Full"` (`:156`).
- **Persistence, in one transaction** (`:179-206`): a Unique Product Identifier, the `passports` document, the presentation configurations, and one Permalink per configuration with the Organization id (`apps/main/src/permalink/application/services/permalink.application.service.ts:177-204`).
- **Domain event.** None.
- **Activity.** None. The controller passes no User id and no correlation id to the service (`passport.controller.ts:290-294`). Probe D: zero entries after a creation.
- **State.** `passports` document: `organizationId`, `templateId`, `createdAt`, `lastStatusChange.currentStatus: "Draft"`, `editingMode` (`passport.schema.ts:23-59`). `templateId` is `null` for a blank Passport (`apps/main/src/passports/domain/passport.ts:71`) and for an imported one (`apps/main/src/aas/infrastructure/serialization/aas-serialization.service.ts:104-125`). It is also set for Passports a bulk import creates from a Template (`apps/main/src/bulk-import/application/services/bulk-import-run.service.ts:240-247`).
- **Query.** `PassportRepository.findAllByOrganizationId(organizationId, { pagination, filter: { status, templateIds, period } })` (`apps/main/src/passports/infrastructure/passport.repository.ts:92-104`) returns a page plus `totalCount` (`apps/main/src/lib/repositories.ts:161-189`). The filter needs the Template ids; there is no "any Template" filter, so a caller without them reads the page and checks `templateId`. `countByOrganizationId` (`passport.repository.ts:106-108`). `PassportsModule` exports the repository (`apps/main/src/passports/passports.module.ts:56`).
- **Not recorded.** Which User created the Passport.
- **Nearest point for a signal.** `createPassportFromTemplate` after `createAndPersistPassport` returns (`passport.service.ts:151-157`). The User id would have to be passed down from the controller, which has it on the request.

### 2.6 Edit Passport data

- **Endpoints.** The client's editor saves a single value with `PATCH /api/v2/passports/:id/submodels/:submodelId/submodel-elements/:idShortPath/$value` when the Passport is restricted to data, and with `PATCH …/submodel-elements/:idShortPath` otherwise (`apps/client/src/composables/aas-editor.ts:300-320`). Table rows use `POST …/rows` and the same value route (`apps/client/src/lib/table/mutations.ts:279`, `:320`). `PATCH …/submodels/:submodelId/$value` changes many values of one Submodel at once.
- **Service.** `DigitalProductDocumentService` checks ownership and the editing mode, then calls `EnvironmentService`. Value and row routes require `assertDataEditable()` (`digital-product-document.service.ts:150`, `:312`, `:346`, `:760`, `:795`); every other route requires `assertStructureEditable()`, which a Passport from a published Template fails (`apps/main/src/digital-product-document/domain/editing-mode.ts:19-36`).
- **Persistence.** The changed Submodel is saved to `submodels` together with the activity (for example `environment.service.ts:700-707`).
- **Domain event.** None.
- **Activity.** Yes, see 1.3. A value edit writes `SubmodelElementValueModified` (`environment.service.ts:693`) or `SubmodelValueModified` (`:1462`); in full mode the editor writes `SubmodelElementModified` (`:651`). Probe E confirms the entry, its `userId` and its `PropertyValueChanged` change with path, old and new value. Saving an unchanged value writes nothing.
- **State.** The new value inside the `submodels` document. That document has no timestamp and no Organization id (`apps/main/src/aas/infrastructure/schemas/submodel.schema.ts:25-72`); it is reached through `passports.environment.submodels`. The Passport's own `updatedAt` is set at creation and not moved by an edit (`apps/main/src/passports/domain/passport.ts:66-76`, `:100-111`; probe E: `updatedAt` equals `createdAt` after the edit).
- **Query.** `ActivityRepository.findByAggregateId(passportId, { filter: { activityType, path }, period })`. For an Organization this means: list its Passports, then ask per Passport. Reading the values themselves: `SubmodelRepository.findByIds` (`apps/main/src/aas/infrastructure/submodel.repository.ts:67-69`) or `EnvironmentService.loadExpandedEnvironment` (`environment.service.ts:1327-1345`); `AasModule` exports both (`apps/main/src/aas/aas.module.ts:43`). A value alone does not show that it was edited unless the earlier value is known.
- **Caveat.** An entry can exist for a change that was rolled back ([#1309](https://github.com/open-dpp/open-dpp/issues/1309), 1.3).

### 2.7 Publish a Passport

- **Endpoint.** `PUT /api/v2/passports/:id/status` with `{ "method": "Publish" }` (`passport.controller.ts:259-275`; client: `apps/client/src/composables/digital-product-document.ts:54`).
- **Service.** `PassportService.modifyPassportStatus` (`passport.service.ts:104-136`): `handleDppStatusChangeRequest` calls `passport.publish()`, which only a draft allows (`apps/main/src/digital-product-document/domain/digital-product-document-status.ts:24-32`, `:60-79`). In one transaction it saves the Passport and freezes all its Permalinks (`passport.service.ts:125-134`).
- **Domain event.** None.
- **Activity.** The code builds a `DigitalProductDocumentStatusChanged` activity with the acting User (`passport.service.ts:118-123`) and never stores it, see 1.3 and [#1032](https://github.com/open-dpp/open-dpp/issues/1032). With the bug fixed, the entry would carry `{ type, oldValue: "Draft", newValue: "Published" }` (`apps/main/src/activity-history/domain/change-events/digital-product-document-status-changed.ts:41-47`; probe A2).
- **State.**
  - `passports.lastStatusChange = { previousStatus: "Draft", currentStatus: "Published" }` (`apps/main/src/digital-product-document/infrastructure/digital-product-document-status-change-db.schema.ts:5-12`). Archiving later turns it into `{ previousStatus: "Published", currentStatus: "Archived" }`; restoring brings `Published` back (`digital-product-document-status.ts:34-58`). Only the last change is kept, without a time.
  - `permalinks.publishedUrl` is set on every Permalink of the Passport (`permalink.application.service.ts:291-302`, `:225-238`) and cannot be changed afterwards (`apps/main/src/permalink/domain/permalink.ts:161-167`). It stays set when the Passport is archived, so it proves "was published at some point". A Permalink that publication missed, such as a GS1 link created afterwards, is frozen when it is next read (`permalink.application.service.ts:259-285`).
  - A published Passport cannot be deleted (`passport.service.ts:228-230`), so this state does not vanish.
- **Query.** `PassportRepository.findAllByOrganizationId(organizationId, { filter: { status: ["Published"] } })`, whose `totalCount` is the number of published Passports of the Organization (`repositories.ts:106-115`, `:171-188`). For one Passport: `PassportRepository.findOne(id).isPublished()` (`apps/main/src/passports/domain/passport.ts:167-169`). Permalinks: `PermalinkRepository.findAllByPassportId` (`apps/main/src/permalink/infrastructure/permalink.repository.ts:253`), `findAllByOrganizationId` (`:339-359`); `PermalinkModule` exports the repository (`apps/main/src/permalink/permalink.module.ts:53-58`).
- **Not recorded.** Who published, and when.
- **Nearest point for a signal.** Inside `modifyPassportStatus` after the transaction (`passport.service.ts:134-135`), where the method, the Passport, the Organization and the User are all at hand.

### 2.8 Open the public view

- **What happens.** The page `/p/:permalink` is public (`apps/client/src/router/routes/presentation/presentation.ts:5-17`). On load it calls three read endpoints and then reports a page view (`apps/client/src/view/presentation/View.vue:41-45`, `apps/client/src/stores/passport.ts:32-56`):
  1. `GET /api/v2/p/:id` (`apps/main/src/permalink/presentation/permalink.controller.ts:139-163`)
  2. `GET /api/v2/p/:id/submodels` and `GET /api/v2/p/:id/shells` (`:490-538`)
  3. `POST /api/v2/passport-metrics/page-views` with `{ permalink, page }` (`apps/client/src/stores/analytics.ts:65-76`)
- **Service.** `PermalinkApplicationService.resolveToPassport` answers for a published Passport, and for an unpublished one only when the caller is a Member of its Organization (`permalink.application.service.ts:139-166`).
- **Domain event / activity.** None.
- **State.** The three reads store nothing, with one exception: a read may freeze a Permalink that publication missed (`:266-285`). The fourth request stores one `passport_metrics` row, see section 4. A GS1 Digital Link is answered with a redirect to the public URL and stores nothing (`apps/main/src/unique-product-identifier/presentation/gs1-resolver.controller.ts:73-93`).
- **What the row does and does not prove.** It names the Organization, the Passport and the Template, and the time. It does not name the viewer. It is also written when a Member opens the page of a draft, because the same access rule applies (`apps/main/src/analytics/presentation/passport-metric.controller.ts:30-33`). It is written by the browser in a separate request that fails silently (`apps/client/src/stores/analytics.ts:73-75`), and anyone can send that request for any published Passport's Permalink.
- **Nearest point for a signal.** Both `PermalinkController.getById` (`permalink.controller.ts:141-148`) and `PassportMetricController.handlePassportPageViewed` (`passport-metric.controller.ts:25-33`) receive `session?.userId` when the viewer is signed in, and use it only for the access check. The cookie reaches them when the public page is served from the instance's own address, which is the default (`apps/main/src/permalink/application/services/base-url-resolver.service.ts:42-60`, `apps/main/src/lib/permalink-fallback.ts:14-16`); an Organization or instance that sets its own `permalinkBaseUrl` may serve the page elsewhere. In the client the point is `View.vue:44-45`.

### 2.9 Download a Data Carrier

- **Endpoint.** `GET /api/v2/permalinks/:id/carrier?format=svg|png&moduleSize=&dpi=&errorCorrection=` (`apps/main/src/permalink/presentation/carrier-export.controller.ts:17-30`), for Members of the Organization that owns the Passport, limited to 60 requests per User and minute (`:10`, `:18-19`).
- **Service.** `CarrierExportService.exportForMember` (`apps/main/src/permalink/application/services/carrier-export.service.ts:25-52`): loads the Permalink and Passport, checks membership, resolves the public URL, renders the symbol.
- **Domain event / activity / state.** None. Nothing is stored, apart from the same catch-up freeze of a Permalink as in 2.8 (`:43-49`).
- **The request does not mean "downloaded".** The client calls the same endpoint to draw the code on screen, with `format: svg`, whenever the component appears (`apps/client/src/composables/data-carrier.ts:81-108`), and again for a download (`:116-132`). On the server an SVG download looks exactly like a display. Only `format=png` is never sent for display.
- **Nearest point for a signal.** On the server `CarrierExportController.getCarrierExport` (`carrier-export.controller.ts:20-30`), which knows the User and the format but not the purpose. In the client `useDataCarrier().download` (`apps/client/src/composables/data-carrier.ts:116-126`), the only place that knows it is a download.

### 2.10 Set Branding

- **Endpoint.** `PUT /api/v2/branding` with `{ logo, primaryColor, permalinkBaseUrl }` and the Organization header (`apps/main/src/branding/presentation/branding.controller.ts:23-31`).
- **Service.** None. The controller calls `BrandingRepository.save` directly (`:28-30`).
- **Persistence.** One `branding` document per Organization, created on the first save and overwritten after that (`apps/main/src/branding/infrastructure/branding.repository.ts:58-86`). Fields: `organizationId` (unique), `logo`, `primaryColor`, `permalinkBaseUrl` (`branding.schema.ts:10-30`). No timestamp, no actor, no history.
- **Domain event / activity.** None.
- **Query.** `BrandingRepository.findOneByOrganizationId(organizationId)` (`branding.repository.ts:24-40`); `BrandingModule` exports it (`apps/main/src/branding/branding.module.ts:24`).
- **Two traps.**
  - The repository returns a default object when no document exists (`:27-37`), so "no document" and "document with empty fields" look the same to a caller. What tells them apart from a set Branding is a non-null `logo`, `primaryColor` or `permalinkBaseUrl`.
  - The client's settings page sends `PUT /branding` on every save, also when only the Organization's name changed (`apps/client/src/view/organizations/OrganizationSettingsView.vue:53-81`). The existence of the document therefore proves a save, not a Branding.
- **Related state.** A logo is a media file chosen in the same form (`OrganizationSettingsView.vue:121-125`); `media` documents carry `ownedByOrganizationId` and `createdByUserId` (`apps/main/src/media/infrastructure/media.schema.ts:41-45`).
- **Nearest point for a signal.** `BrandingController.setOrganizationBranding` (`branding.controller.ts:24-31`). There is no service layer to put it in.

## 3. The `policy` module as precedent

The policy module answers "how much does this Organization hold right now?" by asking other modules' repositories at the moment of the question. Nothing is counted in advance for a Limit.

**The evaluator.** `LimitEvaluatorService.getCurrent(orgId, key)` is one `switch` over the policy key (`apps/main/src/policy/infrastructure/limit-evaluator.service.ts:16-29`):

| Key | Asks | Query |
|---|---|---|
| `MEDIA_STORAGE_LIMIT` | `MediaService.calculateOrganizationStorageUsage(orgId)` | sum of `size` over `media` with `ownedByOrganizationId` (`apps/main/src/media/infrastructure/media.service.ts:336-349`) |
| `PASSPORT_CREATE_LIMIT` | `PassportRepository.countByOrganizationId(orgId)` | `countDocuments({ organizationId })` on `passports` (`passport.repository.ts:106-108`) |
| `ORGANIZATION_MEMBER_LIMIT` | `MembersRepository.countByOrganizationId(orgId)` | `countDocuments` on `member` (`members.repository.ts:71-82`) |

An unknown key throws (`limit-evaluator.service.ts:26-27`). Adding a key means adding a case here and a rule in `PolicyDefinitions` (`apps/main/src/policy/domain/policy-rules.ts:22-48`).

**Who calls it.** `PolicyService.isLimitReached` reads the Organization's stored cap from `limits` and the current value from the evaluator (`apps/main/src/policy/infrastructure/policy.service.ts:41-53`). It is used by:

- `PolicyService.enforce(organizationId, keys)` (`:118-140`), called by the global `PolicyGuard` for routes marked `@Policy(...)` (`policy.guard.ts:23-62`, `apps/main/src/policy/presentation/policy.decorator.ts:6`) and directly by the bulk import and the AI chat;
- `PolicyManagementService.getPolicyUtilization` for `GET /policies/organizations/:organizationId` (`policy-management.service.ts:67-80`, `apps/main/src/policy/presentation/policy.controller.ts:15-26`).

So each evaluation is a fresh query per request, keyed by Organization id. Nothing is cached and nothing is pushed.

**The contrast inside the same module.** A Quota (AI tokens) is not read from other modules' state. It keeps a stored counter in `quotas` that the consumer increments explicitly (`policy.service.ts:142-151`, called from `apps/main/src/ai/chat.service.ts:129`).

**How module boundaries are kept.** The evaluator never touches a Mongoose model of another module. It calls the owner's repository or service class. It gets those classes in two different ways (`apps/main/src/policy/policy.module.ts:19-43`):

1. **By importing the owning module.** `MembersRepository` comes from `OrganizationsModule`, which exports it; the import is a `forwardRef` because the two modules depend on each other (`policy.module.ts:28`, `organizations.module.ts:34`, `:48-54`).
2. **By providing the owner's class again.** `PassportRepository` and `MediaService` are listed as providers of `PolicyModule` itself, and their schemas are registered again with `MongooseModule.forFeature` (`policy.module.ts:21-26`, `:38-39`). `PolicyModule` does not import `PassportsModule` or `MediaModule`, although both export these classes (`passports.module.ts:56`, `apps/main/src/media/media.module.ts:22`). The same pattern appears in `PassportsModule` for `TemplateRepository` and `UniqueProductIdentifierRepository` (`passports.module.ts:26-39`, `:50-51`).

Both ways follow the rule in `CLAUDE.md` that only the owning module's repository reads or writes its collection; the second creates a second instance of the repository class rather than sharing the owner's.

## 4. Analytics of public Passport views

- **Collection.** `passport_metrics`, a MongoDB time-series collection with `date` as the time field and `source` as the meta field, at minute granularity (`apps/main/src/analytics/infrastructure/passport-metric.schema.ts:23-55`).
- **One row per reported page view** (`apps/main/src/analytics/domain/passport-metric.ts:43-61`, `apps/main/src/analytics/infrastructure/passport-metric.service.ts:31-49`):

| Field | Content |
|---|---|
| `_id` | UUID v7 |
| `source.organizationId` | Organization that owns the Passport |
| `source.passportId` | the Passport |
| `source.templateId` | its Template, or `null` |
| `source.type` | `"PageViews"` |
| `date` | server time of the request |
| `values` | two counters of 1: one keyed by the full page URL the browser reported, one by its origin |

- **So it identifies an Organization and a Passport.** The ids are not taken from the request body; the server resolves them from the Permalink (`passport-metric.controller.ts:30-40`, `permalink.application.service.ts:168-175`).
- **It does not identify a viewer.** No User id, session, IP address or user agent is stored. The endpoint is `@OptionalAuth()` and uses the session only to let a Member count a view of a draft (`passport-metric.controller.ts:23-33`).
- **How it is read.** `GET /api/v2/passport-metrics` with the Organization header and `passportId`, `startDate`, `endDate`, `type`, `valueKey`, `period`, optional `templateId` (`passport-metric.controller.ts:51-79`, `apps/main/src/analytics/presentation/dto/passport-metric-query.dto.ts:6-14`). It returns sums per hour, day, week, month or year through `PassportMetricService.computeStatistic` (`passport-metric.service.ts:92-109`). The service also has `findOne(source, date)` for an exact time, `findByIdOrFail` and an unbounded `findAll()` (`:51-90`). There is no method that answers "was this Passport viewed since time T". `AnalyticsModule` exports the service (`apps/main/src/analytics/analytics.module.ts:22`).
- The second measurement type, `FieldAggregate`, is declared and not written by anything in `apps/main/src` (`passport-metric.ts:20-23`).

## 5. Gaps

- **No signal at all on the server:** downloading a Data Carrier.
- **A signal that cannot be attributed:** opening the public view. The row is anonymous, is also written for a Member's preview of a draft, and depends on a second request from the browser.
- **State without an actor:** creating a Passport, publishing, setting Branding. The state is per Organization. For a throwaway Organization with one User that is the same thing; in an Organization with several Members it is not.
- **State without a time:** publishing (`lastStatusChange` has none), verifying the email address, setting Branding. "Done since the Challenge Session started" cannot be read from these fields; only "is the case now".
- **State that expires:** an invitation is deleted by MongoDB when it expires, 48 hours after it was sent.
- **State with no fitting finder:** invitations per Organization or inviter; activities per Organization or User; "has a page view" per Passport. Each would need a new repository method in the owning module.
- **An activity type that is never written:** `DigitalProductDocumentStatusChanged` ([#1032](https://github.com/open-dpp/open-dpp/issues/1032)).
- **Activity entries outside the transaction:** an entry can exist for a change that was not saved ([#1309](https://github.com/open-dpp/open-dpp/issues/1309)).
- **Events:** one exists. Every other action would need an `emit` added inside the module that owns it, or a better-auth hook added in `auth.provider.ts`.

## 6. Not established

- **The second invitation route** (`POST /api/v2/auth/organization/invite-member`) was found by reading the block list, not by calling it.
- **The `user.update` hooks during email verification** were traced through better-auth's `dist` and open-dpp's hook code, not executed.
- **Whether a signed-in User's cookie reaches the public view's requests** when an instance or Organization serves Permalinks from another address was not tested.
- **How the client's Passport editor behaves for element types beyond Property and File** was not followed; the routes it can call are all in the table in 1.3.
- **The Template controller** was assumed to mirror the Passport controller route for route because it uses the same decorators and service; its activity and status routes were confirmed (`apps/main/src/templates/presentation/template.controller.ts:954`, `:974`, `:1001`), the others were not read line by line.

## Appendix: the probe

A throwaway spec, built on the module setup of `apps/main/src/passports/application/services/passport.service.spec.ts:62-106`, was run once with `pnpm exec vitest run` in `apps/main` on `f3d1d90e4` and then deleted. What it did and what it found:

| Probe | Steps | Result |
|---|---|---|
| A | Save a draft Passport; call `PassportService.modifyPassportStatus(…, { method: "Publish" }, { subject, userId })`; read the Passport, its Permalinks and `ActivityRepository.findByAggregateId(passport.id)` | `lastStatusChange = { previousStatus: "Draft", currentStatus: "Published" }`; one Permalink with `publishedUrl` set; **0 activities** |
| A2 | `Passport.create(...)`, then `publish()` with and without `withTracking()` first; read `tracker.stop()` | with tracking: `[{ type: "DigitalProductDocumentStatusChanged", oldValue: "Draft", newValue: "Published" }]`; without: `[]` |
| C | Start a session and a transaction; `ActivityRepository.createMany([activity], { session })`; abort the transaction; read the aggregate's activities | **1 activity** remains |
| D | `PassportService.createAndPersistPassport(organizationId, environment)`; read its activities | **0 activities** |
| E | Create a Passport with one Submodel holding a string Property and an edit permission for the Member; call `digitalProductDocumentService.modifySubmodelElementValue(…, "new", { subject, userId }, "2")`; read activities and the Passport | 1 activity, shown in 1.3, with the caller's `userId` and correlation id; Passport `updatedAt` unchanged |
