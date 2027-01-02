# @open-dpp/api-client

## 7.20.3

No changes in this release.

## 7.20.2

No changes in this release.

## 7.20.1

No changes in this release.

## 7.20.0

No changes in this release.

## 7.19.0

### Minor Changes

- [#1543](https://github.com/open-dpp/open-dpp/pull/1543) [`05f5d46`](https://github.com/open-dpp/open-dpp/commit/05f5d468647f4ff1a4d3d08b7c9482794ab65d20) Thanks [@Hentra](https://github.com/Hentra)! - Organizations can show their passports on a subdomain of their own, such as `passports.example.com`. They enter it in the organization settings and add a CNAME entry that points to the instance; the settings show how far the setup is. Once the domain works over HTTPS, it shows the organization's published passports and nothing else, and new links use it. Links that are already published do not change.
  
  **For operators:** custom domains are on by default and need a reverse proxy that gets a certificate for each of them. open-dpp tells it which hostnames are allowed, by `GET /custom-domains/check?domain=` or as a list that needs the new `OPEN_DPP_CUSTOM_DOMAINS_LIST_TOKEN`. Set `OPEN_DPP_CUSTOM_DOMAINS_ENABLED` to `"false"` if your setup cannot do this. See the new "Custom domains" guide.
  
  **Also changed:**
  
  - Only organization admins and instance admins can change the branding of an organization, including its base URL for passports.
  - `api`, `assets` and `gs1` can no longer be chosen as the short name of a permalink. Existing permalinks keep theirs.
  - `fallbackBaseUrlSource` of a permalink can be `custom-domain`.
  - In the back office, links to passports that are still drafts open on the instance itself instead of at their future public address.

## 7.18.0

### Minor Changes

- [#1587](https://github.com/open-dpp/open-dpp/pull/1587) [`1520aa5`](https://github.com/open-dpp/open-dpp/commit/1520aa57470512626dfbe8239cc130240261641e) Thanks [@florianBieck](https://github.com/florianBieck)! - The passport limit of an organization now applies per calendar year instead of to all passports it ever had. It counts the passports created in the current year that still exist, drafts included, and starts over on 1 January. Deleting a draft frees its place only in the year it was created. A limit of `0` still means unlimited.
  
  A migration keeps the limit of every organization and starts its count with the passports created so far this year, so no organization has less room than before. `OPEN_DPP_DEFAULT_MODEL_CREATE_CAP` keeps its name and is now the default number of passports per organization and calendar year. The year turns at midnight in the time zone of the server, which is UTC in the published image and can be changed with `TZ`.
  
  `GET /policies/organizations/:organizationId` now returns `reset` for `PASSPORT_CREATE_LIMIT`, and a 429 `limit_exceeded` answer carries `reset` for the passport limit and the AI tokens. Both also carry the new `resetDate`, the date of `reset` on the calendar of the server. The usage page and the messages about a reached limit show that date.

## 7.17.4

No changes in this release.

## 7.17.3

### Patch Changes

- [#1591](https://github.com/open-dpp/open-dpp/pull/1591) [`f778863`](https://github.com/open-dpp/open-dpp/commit/f7788636f3ba38338e843dc59c3afd7d04333500) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/client: `axios` ^1.22.0 → ^1.23.0
  - @open-dpp/main: `axios` ^1.22.0 → ^1.23.0
  - @open-dpp/api-client: `axios` ^1.22.0 → ^1.23.0

## 7.17.2

### Patch Changes

- [#1583](https://github.com/open-dpp/open-dpp/pull/1583) [`64bc1ca`](https://github.com/open-dpp/open-dpp/commit/64bc1caa6906a9e315e5506e06436173ababdcbb) Thanks [@florianBieck](https://github.com/florianBieck)! - The German texts in the app and in the mails now address the user with "Sie" everywhere. Before, about 40 texts in the app, most of them for guest access and the account, and the mails about guest access and email changes used "du".

## 7.17.1

No changes in this release.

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

- [#1564](https://github.com/open-dpp/open-dpp/pull/1564) [`6c78a0d`](https://github.com/open-dpp/open-dpp/commit/6c78a0d409c15d891309b52b684a9e3e6b3c9c13) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/api-client: `msw` ^3.0.12 → ^3.0.13 (dev)

- [#1565](https://github.com/open-dpp/open-dpp/pull/1565) [`1a90e96`](https://github.com/open-dpp/open-dpp/commit/1a90e96f784d7f8ec55f1fa32da9917a95538ede) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/api-client: `rollup` ^5.1.0 → ^5.2.1 (dev)

## 7.16.0

No changes in this release.

## 7.15.4

No changes in this release.

## 7.15.3

No changes in this release.

## 7.15.2

### Patch Changes

- [#1546](https://github.com/open-dpp/open-dpp/pull/1546) [`b199405`](https://github.com/open-dpp/open-dpp/commit/b1994051f0f640fcfb8ffdbb1950bdf920d26df6) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/api-client: `rollup` ^4.71.1 → ^5.1.0 (dev)

## 7.15.1

### Patch Changes

- [#1533](https://github.com/open-dpp/open-dpp/pull/1533) [`939c1ca`](https://github.com/open-dpp/open-dpp/commit/939c1ca8ead8404b5562f75264ae09f9442a0a93) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/api-client: `msw` ^3.0.11 → ^3.0.12 (dev)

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

No changes in this release.

## 7.14.3

No changes in this release.

## 7.14.2

No changes in this release.

## 7.14.1

### Patch Changes

- [#1358](https://github.com/open-dpp/open-dpp/pull/1358) [`da982be`](https://github.com/open-dpp/open-dpp/commit/da982be1e30143de05b349617b56dd11a25ecf9c) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/main: `@types/node` ^26.6.11 → ^26.6.12 (dev)
  - @open-dpp/api-client: `@types/node` ^26.6.11 → ^26.6.12 (dev)
  - @open-dpp/dto: `@types/node` ^26.6.11 → ^26.6.12 (dev)

- [#1508](https://github.com/open-dpp/open-dpp/pull/1508) [`c6e832a`](https://github.com/open-dpp/open-dpp/commit/c6e832a3dd14fb52f8bb4750847632ab9cedf664) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/api-client: `rollup` ^4.71.0 → ^4.71.1 (dev)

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

- [#1497](https://github.com/open-dpp/open-dpp/pull/1497) [`5ddf561`](https://github.com/open-dpp/open-dpp/commit/5ddf5613ce1a51de8a97d0cda6f49a159a0c1e7d) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/api-client: `msw` ^3.0.10 → ^3.0.11 (dev)

## 7.13.4

No changes in this release.

## 7.13.3

### Patch Changes

- [#1490](https://github.com/open-dpp/open-dpp/pull/1490) [`6adee53`](https://github.com/open-dpp/open-dpp/commit/6adee53482de5a2e68c6596e1669ce4ea73a39b7) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/api-client: `rollup` ^4.70.2 → ^4.71.0 (dev)

- [#1493](https://github.com/open-dpp/open-dpp/pull/1493) [`3db7d03`](https://github.com/open-dpp/open-dpp/commit/3db7d0389e7d966d85702fdfdf99826064d2f6b7) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/client: `axios` ^1.21.1 → ^1.22.0
  - @open-dpp/main: `axios` ^1.21.1 → ^1.22.0
  - @open-dpp/api-client: `axios` ^1.21.1 → ^1.22.0

## 7.13.2

### Patch Changes

- [#1465](https://github.com/open-dpp/open-dpp/pull/1465) [`32c90d6`](https://github.com/open-dpp/open-dpp/commit/32c90d61d78502b5544dce0ca0c2957c8cbcd999) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/api-client: `@rollup/plugin-typescript` ^12.3.1 → ^12.4.0 (dev)

- [#1488](https://github.com/open-dpp/open-dpp/pull/1488) [`7471aef`](https://github.com/open-dpp/open-dpp/commit/7471aef739e42e287320513b940de9b7cecbfb0d) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/api-client: `rollup` ^4.69.3 → ^4.70.2 (dev)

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

No changes in this release.

## 7.12.2

### Patch Changes

- [#1434](https://github.com/open-dpp/open-dpp/pull/1434) [`a109a0f`](https://github.com/open-dpp/open-dpp/commit/a109a0f7d3fbecc16a9ecd15f921e3ecdd51d72c) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/api-client: `msw` ^3.0.9 → ^3.0.10 (dev)

## 7.12.1

No changes in this release.

## 7.12.0

No changes in this release.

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

### Patch Changes

- [#1386](https://github.com/open-dpp/open-dpp/pull/1386) [`cee6532`](https://github.com/open-dpp/open-dpp/commit/cee6532d897ab810791e6b58f34474a8784414ca) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/api-client: `msw` ^3.0.8 → ^3.0.9 (dev)

## 7.8.2

No changes in this release.

## 7.8.1

### Patch Changes

- [#1370](https://github.com/open-dpp/open-dpp/pull/1370) [`25dfc9c`](https://github.com/open-dpp/open-dpp/commit/25dfc9c080d1d07b2a8d7430004a0fbf066aff11) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/api-client: `rollup` ^4.69.1 → ^4.69.3 (dev)

## 7.8.0

No changes in this release.

## 7.7.2

### Patch Changes

- [#1355](https://github.com/open-dpp/open-dpp/pull/1355) [`823f0a9`](https://github.com/open-dpp/open-dpp/commit/823f0a919c7db9fd40c19fbf561d19846919fe6a) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/api-client: `rollup` ^4.68.9 → ^4.69.1 (dev)

- [#1361](https://github.com/open-dpp/open-dpp/pull/1361) [`581f766`](https://github.com/open-dpp/open-dpp/commit/581f766fdcac905aa847c4237b8a5a6c67d55512) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:
  
  - @open-dpp/api-client: `msw` ^2.15.0 → ^3.0.8 (dev)

## 7.7.1

No changes in this release.

## 7.7.0

### Minor Changes

- [#1348](https://github.com/open-dpp/open-dpp/pull/1348) [`488de6e`](https://github.com/open-dpp/open-dpp/commit/488de6e84896ec5f9d50dbe1e68802813b4b4d0c) Thanks [@mr42](https://github.com/mr42)! - Templates can be copied by one click in the templates overview

## 7.6.2

No changes in this release.

## 7.6.1

### Patch Changes

- [#1318](https://github.com/open-dpp/open-dpp/pull/1318) [`c697674`](https://github.com/open-dpp/open-dpp/commit/c69767428e2ebd2696842edd5b6aedc5fbc2acd0) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/api-client: `rollup` ^4.68.8 → ^4.68.9 (dev)

## 7.6.0

## 7.5.3

### Patch Changes

- [#1280](https://github.com/open-dpp/open-dpp/pull/1280) [`3dbe4d8`](https://github.com/open-dpp/open-dpp/commit/3dbe4d81fd376a53c926bdd48d391c56cf3ef6e0) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@types/node` ^26.6.6 → ^26.6.10 (dev)
  - @open-dpp/api-client: `@types/node` ^26.6.6 → ^26.6.10 (dev)
  - @open-dpp/dto: `@types/node` ^26.6.6 → ^26.6.10 (dev)

- [#1295](https://github.com/open-dpp/open-dpp/pull/1295) [`809ee9b`](https://github.com/open-dpp/open-dpp/commit/809ee9bb170ad575f356ffdacbf8ec235e7b6f16) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/main: `@types/node` ^26.6.10 → ^26.6.11 (dev)
  - @open-dpp/api-client: `@types/node` ^26.6.10 → ^26.6.11 (dev)
  - @open-dpp/dto: `@types/node` ^26.6.10 → ^26.6.11 (dev)

## 7.5.2

## 7.5.1

## 7.5.0

### Minor Changes

- [#1236](https://github.com/open-dpp/open-dpp/pull/1236) [`668e1e1`](https://github.com/open-dpp/open-dpp/commit/668e1e16c6fdd3d95721de7f91c0130889cd12f4) Thanks [@florianBieck](https://github.com/florianBieck)! - The media library and the media picker load the media of the organization one page at a time: six files, newest first. Before, they loaded the info of every file the organization has. An upload shows the first page, where the new file comes first. After a delete the shown page is loaded again, and the previews of the files that stay do not request their files again. The grid has the previous/next bar of the other lists, with the number of all files.

  Breaking: `GET /media/by-organization` no longer answers a bare array with every file. It takes the query parameters `limit` (1 to 100, 100 when absent) and `cursor` and answers `{ paging_metadata: { cursor, total_count }, result }` like the other list endpoints, newest first. The api-client method `media.getMediaInfoByOrganization` takes `{ limit, cursor }` and returns that page. The api-client type `MediaInfoDto` now comes from `@open-dpp/dto` and has every field the backend returns.

  The buttons of the previous/next bar below every list have an accessible name and a tooltip. After a list loads its page again, for example when an API key was revoked, a later page that was opened before no longer repeats an entry or shows a wrong range.

## 7.4.2

## 7.4.1

### Patch Changes

- [#1265](https://github.com/open-dpp/open-dpp/pull/1265) [`b7723ed`](https://github.com/open-dpp/open-dpp/commit/b7723eda8996e67be57b3aa7b22126ae74cfd937) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/client: `axios` ^1.20.0 → ^1.21.1
  - @open-dpp/main: `axios` ^1.20.0 → ^1.21.1
  - @open-dpp/api-client: `axios` ^1.20.0 → ^1.21.1

## 7.4.0

### Minor Changes

- [#1259](https://github.com/open-dpp/open-dpp/pull/1259) [`cbe2287`](https://github.com/open-dpp/open-dpp/commit/cbe22870a52602914fa3d7b2ffcaa2218244cb33) Thanks [@mr42](https://github.com/mr42)! - The bulk import overview shows each config ID, which is copied on click. The template ID links to the template and opens in a new tab. All copy actions now confirm success and report failures.

## 7.3.4

### Patch Changes

- [#1249](https://github.com/open-dpp/open-dpp/pull/1249) [`8216bf6`](https://github.com/open-dpp/open-dpp/commit/8216bf6bc70e5e69149ee39f628a78bd188dd023) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/api-client: `rollup` ^4.65.0 → ^4.68.8 (dev)

- [#1250](https://github.com/open-dpp/open-dpp/pull/1250) [`54e1556`](https://github.com/open-dpp/open-dpp/commit/54e1556cdf6a3f6f83176e2c79603c12a29cca92) Thanks [@renovate](https://github.com/apps/renovate)! - Update dependencies:

  - @open-dpp/api-client: `tslib` ^2.8.1 → ^2.9.1 (dev)

## 7.3.3

## 7.3.2

## 7.3.1

## 7.3.0

## 7.2.0

## 7.1.2

## 7.1.1

## 7.1.0

## 7.0.1

## 7.0.0

### Major Changes

- [#1192](https://github.com/open-dpp/open-dpp/pull/1192) [`fb90dc4`](https://github.com/open-dpp/open-dpp/commit/fb90dc4a259fb5bd653a6a60e3b7ca56b27e8280) Thanks [@mr42](https://github.com/mr42)! - - A template that is no longer a draft is read-only. A passport created from a published template after this change only allows overwriting data values (table rows can still be added and deleted). Existing passports keep their stored `Full` editing mode. Passports from draft templates or without a template stay fully editable.
  - The last remaining row of a table (its header row) cannot be deleted; deleting a row while others remain is allowed, and the next row becomes the header. Rows cannot be added to a table without columns.
  - Breaking: removed `PUT /templates/:id/passport-editing-mode` and `PUT /passports/:id/editing-mode`, the related DTOs and the api-client methods `setEditingMode` / `setPassportEditingMode`. The template field `passportEditingMode` is replaced by the derived `editingMode`.
  - Client: published templates open in a read-only editor, restricted passports hide column actions, and table rows get a "Clear row values" action.

## 6.6.2

## 6.6.1

## 6.6.0

### Minor Changes

- [#1185](https://github.com/open-dpp/open-dpp/pull/1185) [`0f33629`](https://github.com/open-dpp/open-dpp/commit/0f33629e5d528cda9f7477c89b1eea4414a10463) Thanks [@mr42](https://github.com/mr42)! - Fix tests in main and e2e

### Patch Changes

- [#1149](https://github.com/open-dpp/open-dpp/pull/1149) [`0d27e45`](https://github.com/open-dpp/open-dpp/commit/0d27e45ead4375e66fbd8e3751dcc4cc8b779eba) Thanks [@mr42](https://github.com/mr42)! - Add guest access for external verified users such as repairers. Organization owners invite a person by email and assign a guest role (Repairer, Recycler, Market Surveillance Authority, Independent Operator, Supplier). The invitation is accepted explicitly after sign-in or sign-up with the invited address. A guest is not a member: they can only read, via the presentation view of a passport, and only after the owner has granted access. A guest reads everything the public reads, plus the fields that the access rules allow for their role. Admins, owners, members and guests fall back to the rule of the public for objects without a rule of their own, so existing passports need no migration and new submodels no longer get a default rule per guest role. A guest-only field needs a Read rule for the guest role first, and then the public Read rule can be removed. A role's own rules win over the public rule, on the object and on its parents. Owners manage guests (invite, change role, revoke) in the new organization guests view, and guests are notified by email about invitations, role changes and revocations. The shared subject role hierarchy now lives in `@open-dpp/permission`.

## 6.5.5

## 6.5.4

## 6.5.3

## 6.5.2

## 6.5.1

## 6.5.0

## 6.4.4

## 6.4.3

## 6.4.2

### Patch Changes

- [#1142](https://github.com/open-dpp/open-dpp/pull/1142) [`c9645c1`](https://github.com/open-dpp/open-dpp/commit/c9645c19192819d953bf1b70d09d973544110789) Thanks [@florianBieck](https://github.com/florianBieck)! - Build the project with TypeScript 6.0 instead of 5.9. TypeScript only type-checks here, so the Docker image, the web client and the published `@open-dpp/dto` and `@open-dpp/api-client` packages contain the same code as before, and nothing changes for projects that use the two packages. When you build from source, `pnpm install` installs TypeScript 6.0.3. The backend now type-checks in strict mode, so a `catch` variable is `unknown` until the code narrows it.

## 6.4.1

## 6.4.0

### Minor Changes

- [#1130](https://github.com/open-dpp/open-dpp/pull/1130) [`6e81265`](https://github.com/open-dpp/open-dpp/commit/6e81265cb02deaef5f3279b971e8e57a80f2095e) Thanks [@florianBieck](https://github.com/florianBieck)! - Members can download the Carrier Export of a permalink as SVG (sized in mm) or PNG (at a chosen DPI) from `GET /permalinks/:id/carrier`, with a four-module quiet zone, a module size and an error-correction level. The api-client gains `permalinks.getCarrierExport`, and the back office shows and downloads the server-rendered Data Carrier instead of drawing its own.

## 6.3.6

## 6.3.5

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@6.3.5

## 6.3.4

### Patch Changes

- Updated dependencies [[`f6f684e`](https://github.com/open-dpp/open-dpp/commit/f6f684ec12181df529a8f0aada265b21cb2cb7fe)]:
  - @open-dpp/dto@6.3.4

## 6.3.3

### Patch Changes

- [#1111](https://github.com/open-dpp/open-dpp/pull/1111) [`23201ff`](https://github.com/open-dpp/open-dpp/commit/23201ffe3c041ecdc24e1fa28bb6805614a66c05) Thanks [@Hentra](https://github.com/Hentra)! - Keep AI assistant chats out of the server logs. Chat messages are no longer logged, and errors from the chat are logged by name and stack trace only, since their messages can quote the conversation. The server now also refuses to start while `MISTRAL_DEBUG` or `LANGCHAIN_VERBOSE` is set, because either makes the AI libraries print every chat message and reply to the logs.

- Updated dependencies []:
  - @open-dpp/dto@6.3.3

## 6.3.2

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@6.3.2

## 6.3.1

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@6.3.1

## 6.3.0

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@6.3.0

## 6.2.4

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@6.2.4

## 6.2.3

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@6.2.3

## 6.2.2

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@6.2.2

## 6.2.1

### Patch Changes

- [#1019](https://github.com/open-dpp/open-dpp/pull/1019) [`7ad9670`](https://github.com/open-dpp/open-dpp/commit/7ad9670cf7eefa079fef8afbc9fa44e118e14a83) Thanks [@mr42](https://github.com/mr42)! - Published passports can be exported to upload them to the EU registry.

- Updated dependencies [[`7ad9670`](https://github.com/open-dpp/open-dpp/commit/7ad9670cf7eefa079fef8afbc9fa44e118e14a83)]:
  - @open-dpp/dto@6.2.1

## 6.2.0

### Minor Changes

- [#1017](https://github.com/open-dpp/open-dpp/pull/1017) [`f4c6f7c`](https://github.com/open-dpp/open-dpp/commit/f4c6f7cd1d3e50dc1376a88d14818dee768ecc33) Thanks [@mr42](https://github.com/mr42)! - Templates and passports can be filterd by multiple status and by date range. In addition, passports can also be filtered by template. Further ui improvements for passport creation dialog for long template names.

### Patch Changes

- Updated dependencies [[`f4c6f7c`](https://github.com/open-dpp/open-dpp/commit/f4c6f7cd1d3e50dc1376a88d14818dee768ecc33)]:
  - @open-dpp/dto@6.2.0

## 6.1.4

### Patch Changes

- [#904](https://github.com/open-dpp/open-dpp/pull/904) [`71c16fc`](https://github.com/open-dpp/open-dpp/commit/71c16fc23c4ccf7f9b82d14e822ed6fbd71fac36) Thanks [@mr42](https://github.com/mr42)! - In the template editor a user can restrict editing of derived passports to data only. Meaning, the structure, layout and security rules of a passport created from a template with restriction enabled cannot be modified. Only the data values of such a passport can be modified.

- Updated dependencies [[`71c16fc`](https://github.com/open-dpp/open-dpp/commit/71c16fc23c4ccf7f9b82d14e822ed6fbd71fac36)]:
  - @open-dpp/dto@6.1.4

## 6.1.3

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@6.1.3

## 6.1.2

### Patch Changes

- [#976](https://github.com/open-dpp/open-dpp/pull/976) [`d1dc6c7`](https://github.com/open-dpp/open-dpp/commit/d1dc6c7116f5eb999a730a41d662c5d6368a62ce) Thanks [@mr42](https://github.com/mr42)! - Official templates are imported into an organization automatically when it's created, and can be re-imported at any time via "Import official templates" on the templates. The Github repository where the official templates are loaded from is configurable via environment variable.

- Updated dependencies [[`d1dc6c7`](https://github.com/open-dpp/open-dpp/commit/d1dc6c7116f5eb999a730a41d662c5d6368a62ce)]:
  - @open-dpp/dto@6.1.2

## 6.1.1

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@6.1.1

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

## 6.0.0

### Major Changes

- [#876](https://github.com/open-dpp/open-dpp/pull/876) [`38a9a4c`](https://github.com/open-dpp/open-dpp/commit/38a9a4c0e5949e516222ca0937822ffd4402bf20) Thanks [@florianBieck](https://github.com/florianBieck)! - Organization slugs are an internal detail equal to the organization id, so organization names no longer need to be unique.

  - `POST /organizations` accepts `{ name }` only and validates it (non-empty after trimming). A `slug` in the body is ignored; `logo` and `metadata` are no longer part of the create type (they were never forwarded).
  - `OrganizationDto` is now a zod schema in `@open-dpp/dto` (re-exported by `@open-dpp/api-client`): `slug` is removed, the never-sent `updatedAt` is gone, and `createdAt` is an ISO string instead of `Date`.
  - Organization responses no longer include the always-empty `members` array.
  - Existing organizations are backfilled to `slug = id` on every startup.
  - The raw better-auth routes `/organization/update` and `/organization/check-slug` return 403, like `/organization/create` already did.

### Patch Changes

- Updated dependencies [[`38a9a4c`](https://github.com/open-dpp/open-dpp/commit/38a9a4c0e5949e516222ca0937822ffd4402bf20)]:
  - @open-dpp/dto@6.0.0

## 5.3.0

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@5.3.0

## 5.2.0

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@5.2.0

## 5.1.0

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@5.1.0

## 5.0.0

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@5.0.0

## 4.0.1

### Patch Changes

- [#725](https://github.com/open-dpp/open-dpp/pull/725) [`5f4fb21`](https://github.com/open-dpp/open-dpp/commit/5f4fb215013e05dd129217a71ed457296bd82d25) Thanks [@mr42](https://github.com/mr42)! - In the passport and template editors, sections, subsections, and data fields can be moved.

- Updated dependencies [[`5f4fb21`](https://github.com/open-dpp/open-dpp/commit/5f4fb215013e05dd129217a71ed457296bd82d25)]:
  - @open-dpp/dto@4.0.1

## 4.0.0

### Major Changes

- [#716](https://github.com/open-dpp/open-dpp/pull/716) [`e3a23b6`](https://github.com/open-dpp/open-dpp/commit/e3a23b6804ff11fb57fd3471aec790185ef03ae6) Thanks [@Hentra](https://github.com/Hentra)! - Simplified installation with breaking configuration changes.

  The Ollama AI provider was removed; Mistral (`codestral-latest`) is now the only supported provider. `OPEN_DPP_OLLAMA_URL` was dropped from the env schema and the `ollama` value was removed from the `AiProvider` enum in the API client. Existing AI configurations using Ollama must be migrated to Mistral (set `OPEN_DPP_MISTRAL_API_KEY`).

  MongoDB configuration now accepts either a connection URI or individual connection settings: provide `OPEN_DPP_MONGODB_URI`, or all of `OPEN_DPP_MONGODB_HOST`, `OPEN_DPP_MONGODB_PORT`, `OPEN_DPP_MONGODB_USER` and `OPEN_DPP_MONGODB_PASSWORD`. Host/port setups without credentials no longer pass validation. `OPEN_DPP_MONGODB_USER`, `OPEN_DPP_MONGODB_PASSWORD` and `OPEN_DPP_MONGODB_DATABASE` are optional when using a URI; `OPEN_DPP_MONGODB_DATABASE` defaults to `management`.

  The example deployment was simplified (MongoDB single-node replica set with Mailpit for local development) and a new production setup guide covers MongoDB, SMTP and S3-compatible storage.

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@4.0.0

## 3.6.0

### Minor Changes

- [#722](https://github.com/open-dpp/open-dpp/pull/722) [`3720c86`](https://github.com/open-dpp/open-dpp/commit/3720c8615cf26e57492525cc2b7a7e090990efb7) Thanks [@florianBieck](https://github.com/florianBieck)! - API Keys are now manageable

### Patch Changes

- Updated dependencies [[`3720c86`](https://github.com/open-dpp/open-dpp/commit/3720c8615cf26e57492525cc2b7a7e090990efb7)]:
  - @open-dpp/dto@3.6.0

## 3.5.0

### Minor Changes

- [#707](https://github.com/open-dpp/open-dpp/pull/707) [`3372e4f`](https://github.com/open-dpp/open-dpp/commit/3372e4fed94f7217fb3a60036dd044dc8cfe483d) Thanks [@florianBieck](https://github.com/florianBieck)! - Organization owners can remove members. New `DELETE /organizations/members/:id` endpoint (owner-only, cross-organization guarded); owners and the acting user cannot be removed. Removing a member clears the organization from their sessions' active organization. The members list gains a remove button with a confirmation dialog.

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@3.5.0

## 3.4.0

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@3.4.0

## 3.3.0

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@3.3.0

## 3.2.0

### Minor Changes

- [#671](https://github.com/open-dpp/open-dpp/pull/671) [`7b398df`](https://github.com/open-dpp/open-dpp/commit/7b398dfdc15c76e0a2bd8a4691eb6c9c09d94e5b) Thanks [@mr42](https://github.com/mr42)! - Add bulk import feature such that a REO user can create up to 1000 passports at once.

### Patch Changes

- Updated dependencies [[`7b398df`](https://github.com/open-dpp/open-dpp/commit/7b398dfdc15c76e0a2bd8a4691eb6c9c09d94e5b)]:
  - @open-dpp/dto@3.2.0

## 3.1.4

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@3.1.4

## 3.1.3

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@3.1.3

## 3.1.2

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@3.1.2

## 3.1.1

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@3.1.1

## 3.1.0

### Patch Changes

- Updated dependencies [[`6f6154f`](https://github.com/open-dpp/open-dpp/commit/6f6154f38b07290ec19595cbbe2eeda6939aa887)]:
  - @open-dpp/dto@3.1.0

## 3.0.0

### Major Changes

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

## 2.10.0

### Minor Changes

- [#621](https://github.com/open-dpp/open-dpp/pull/621) [`29e3399`](https://github.com/open-dpp/open-dpp/commit/29e3399add99e620140e2d10dd4c33e999f33756) Thanks [@Hentra](https://github.com/Hentra)! - Add 26 more languages to multilanguage description

### Patch Changes

- Updated dependencies [[`29e3399`](https://github.com/open-dpp/open-dpp/commit/29e3399add99e620140e2d10dd4c33e999f33756)]:
  - @open-dpp/dto@2.10.0

## 2.9.0

### Minor Changes

- [#673](https://github.com/open-dpp/open-dpp/pull/673) [`3cc4e84`](https://github.com/open-dpp/open-dpp/commit/3cc4e84841d551aa8b15bf2e5ddce08764c7cca6) Thanks [@mr42](https://github.com/mr42)! - Allow admin to resend reset or verification email. Allow users to resend verification email in their profile. Add email verification page to give user feedback about verification success/ error

### Patch Changes

- Updated dependencies [[`2ace889`](https://github.com/open-dpp/open-dpp/commit/2ace8898a659bcdf8112972e2cae8d288fb1150e)]:
  - @open-dpp/dto@2.9.0

## 2.8.0

### Minor Changes

- [#632](https://github.com/open-dpp/open-dpp/pull/632) [`b3d58fe`](https://github.com/open-dpp/open-dpp/commit/b3d58fe9ef20e14fa9abbd952e49e51789212800) Thanks [@mr42](https://github.com/mr42)! - Rename list to table. Multiple columns can be grouped. Nested tables are possible now.

### Patch Changes

- Updated dependencies [[`b3d58fe`](https://github.com/open-dpp/open-dpp/commit/b3d58fe9ef20e14fa9abbd952e49e51789212800)]:
  - @open-dpp/dto@2.8.0

## 2.7.0

### Minor Changes

- [#601](https://github.com/open-dpp/open-dpp/pull/601) [`403f74e`](https://github.com/open-dpp/open-dpp/commit/403f74ef849fe2fcb5d5fd0771783584fb801928) Thanks [@mr42](https://github.com/mr42)! - Represent links as Property with valueType AnyUri instead of using ReferenceElement. Add api versioning to REST-API.

### Patch Changes

- Updated dependencies [[`403f74e`](https://github.com/open-dpp/open-dpp/commit/403f74ef849fe2fcb5d5fd0771783584fb801928)]:
  - @open-dpp/dto@2.7.0

## 2.6.0

### Minor Changes

- [#587](https://github.com/open-dpp/open-dpp/pull/587) [`f8ec4ed`](https://github.com/open-dpp/open-dpp/commit/f8ec4ed20a0e6e9ada5eec60465293b0585c726d) Thanks [@mr42](https://github.com/mr42)! - Organization owners can change the role of a member.

### Patch Changes

- Updated dependencies [[`f8ec4ed`](https://github.com/open-dpp/open-dpp/commit/f8ec4ed20a0e6e9ada5eec60465293b0585c726d)]:
  - @open-dpp/dto@2.6.0

## 2.5.0

### Patch Changes

- Updated dependencies [[`cdf8621`](https://github.com/open-dpp/open-dpp/commit/cdf8621873ca0d98abe101bcb320b8a08a34e360)]:
  - @open-dpp/dto@2.5.0

## 2.4.0

### Minor Changes

- [#580](https://github.com/open-dpp/open-dpp/pull/580) [`d5f0b69`](https://github.com/open-dpp/open-dpp/commit/d5f0b69cdd15f8d13b5bfe7f9c7e66534b79d2da) Thanks [@mr42](https://github.com/mr42)! - Add activity history to passports and templates.

### Patch Changes

- Updated dependencies [[`d5f0b69`](https://github.com/open-dpp/open-dpp/commit/d5f0b69cdd15f8d13b5bfe7f9c7e66534b79d2da)]:
  - @open-dpp/dto@2.4.0

## 2.3.0

### Major Changes

- Realign the `@open-dpp/*` fixed version group above npm's burned version range. `@open-dpp/api-client@1.0.0` — and the whole `1.x`–`2.2.x` line — was published in 2025, then unpublished; npm permanently reserves those numbers, so `1.0.0` could never publish again and the package stayed stuck at `0.6.0`. The changes staged under `1.0.0` below ship here as `2.3.0`. See [ADR 0001](../../docs/adr/0001-jump-published-packages-past-burned-npm-versions.md).

## 1.0.0

### Major Changes

- [#520](https://github.com/open-dpp/open-dpp/pull/520) [`cf7dbd0`](https://github.com/open-dpp/open-dpp/commit/cf7dbd0d01313e50d4eec39a65944d98f417ba88) Thanks [@florianBieck](https://github.com/florianBieck)! - Added granular passport UI customization capabilities and refactored presentation layer into permalink structure.

### Patch Changes

- Updated dependencies [[`cf7dbd0`](https://github.com/open-dpp/open-dpp/commit/cf7dbd0d01313e50d4eec39a65944d98f417ba88)]:
  - @open-dpp/dto@1.0.0

## 0.6.0

### Minor Changes

- [#575](https://github.com/open-dpp/open-dpp/pull/575) [`9e62648`](https://github.com/open-dpp/open-dpp/commit/9e62648707401f6d50dc54bbb1fd4f892a49dad6) Thanks [@mr42](https://github.com/mr42)! - Use swagger documentation instead of vitest open api documentation. Correct parameter syntax in open api documentation from :id to {id}.

### Patch Changes

- Updated dependencies [[`9e62648`](https://github.com/open-dpp/open-dpp/commit/9e62648707401f6d50dc54bbb1fd4f892a49dad6)]:
  - @open-dpp/dto@0.6.0

## 0.5.0

### Minor Changes

- [#572](https://github.com/open-dpp/open-dpp/pull/572) [`4d5c918`](https://github.com/open-dpp/open-dpp/commit/4d5c9182459b9d46793b88fbd6193c512a1c3b9c) Thanks [@mr42](https://github.com/mr42)! - Add endpoint to modify value of submodel.

### Patch Changes

- Updated dependencies [[`4d5c918`](https://github.com/open-dpp/open-dpp/commit/4d5c9182459b9d46793b88fbd6193c512a1c3b9c)]:
  - @open-dpp/dto@0.5.0

## 0.4.4

### Patch Changes

- [#544](https://github.com/open-dpp/open-dpp/pull/544) [`19bce7c`](https://github.com/open-dpp/open-dpp/commit/19bce7c2e336f8d4ec53eab6de48315188aaa04f) Thanks [@mr42](https://github.com/mr42)! - Add instance setting OPEN_DPP_INSTANCE_ORGANIZATION_CREATION_ENABLED. If it is disabled only administrators are allowed to add new organizations. In addition the list of pending invitations are shown for new registered users and also within the profile view. Furthermore, the routing flow for users without organization has been corrected.

- [#564](https://github.com/open-dpp/open-dpp/pull/564) [`8b0e301`](https://github.com/open-dpp/open-dpp/commit/8b0e30179a1d874e927b94be0877212985a97b69) Thanks [@Hentra](https://github.com/Hentra)! - Change Id and id to ID in frontend

- Updated dependencies [[`19bce7c`](https://github.com/open-dpp/open-dpp/commit/19bce7c2e336f8d4ec53eab6de48315188aaa04f), [`8b0e301`](https://github.com/open-dpp/open-dpp/commit/8b0e30179a1d874e927b94be0877212985a97b69)]:
  - @open-dpp/dto@0.4.4

## 0.4.3

### Patch Changes

- [#556](https://github.com/open-dpp/open-dpp/pull/556) [`d5c6ddf`](https://github.com/open-dpp/open-dpp/commit/d5c6ddf976cf87947cacc2b59aaaf2666501d5b1) Thanks [@Hentra](https://github.com/Hentra)! - Allow deletion of media files

- Updated dependencies []:
  - @open-dpp/dto@0.4.3

## 0.4.2

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@0.4.2

## 0.4.1

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@0.4.1

## 0.4.0

### Minor Changes

- [#513](https://github.com/open-dpp/open-dpp/pull/513) [`ca55ba0`](https://github.com/open-dpp/open-dpp/commit/ca55ba0529752cdd852ba41fcc357dfc1b27bacb) Thanks [@florianBieck](https://github.com/florianBieck)! - Updated dependencies to minor and patch versions

### Patch Changes

- Updated dependencies [[`ca55ba0`](https://github.com/open-dpp/open-dpp/commit/ca55ba0529752cdd852ba41fcc357dfc1b27bacb)]:
  - @open-dpp/dto@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@0.3.0

## 0.2.2

### Patch Changes

- [#514](https://github.com/open-dpp/open-dpp/pull/514) [`5f8a7ff`](https://github.com/open-dpp/open-dpp/commit/5f8a7ff23a611237652e9bc9e01a5be97ef445d1) Thanks [@Hentra](https://github.com/Hentra)! - Add an option to set the branding color for an organization

- Updated dependencies [[`5f8a7ff`](https://github.com/open-dpp/open-dpp/commit/5f8a7ff23a611237652e9bc9e01a5be97ef445d1)]:
  - @open-dpp/dto@0.2.2

## 0.2.1

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@0.2.1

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
  - @open-dpp/dto@0.2.0

## 0.1.4

### Patch Changes

- [#464](https://github.com/open-dpp/open-dpp/pull/464) [`48fc474`](https://github.com/open-dpp/open-dpp/commit/48fc474a3e54a1aa0a1f0601fa9af1215dfea86c) Thanks [@florianBieck](https://github.com/florianBieck)! - Change lint and format tooling to oxlint and oxfmt.

- Updated dependencies [[`48fc474`](https://github.com/open-dpp/open-dpp/commit/48fc474a3e54a1aa0a1f0601fa9af1215dfea86c)]:
  - @open-dpp/dto@0.1.4

## 0.1.3

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@0.1.3

## 0.1.2

### Patch Changes

- Updated dependencies []:
  - @open-dpp/dto@0.1.2

## 0.1.1

### Patch Changes

- [#495](https://github.com/open-dpp/open-dpp/pull/495) [`69e6c29`](https://github.com/open-dpp/open-dpp/commit/69e6c2929e3a5d1a23fa85126dcf42478c28bc06) Thanks [@florianBieck](https://github.com/florianBieck)! - Implementing a status endpoint and UI changes to display a version.

- Updated dependencies [[`69e6c29`](https://github.com/open-dpp/open-dpp/commit/69e6c2929e3a5d1a23fa85126dcf42478c28bc06)]:
  - @open-dpp/dto@0.1.1
