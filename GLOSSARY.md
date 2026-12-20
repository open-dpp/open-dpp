# open-dpp — Domain Language

Glossary of terms specific to open-dpp. Definitions describe what each term _is_, not how it is implemented.
Platform for managing Digital Product Passports, modelled on the IEC 63278 Asset Administration Shell (AAS) standard.

## Identity & Account

**User**:
A person who can sign in. Distinct from the Organization(s) they belong to, from their Profile (their editable settings), and from their Account(s) (their links to authentication methods).
_Not to be confused with_: Account (a User's link to an authentication method) or Member (a User's link to an Organization).

**Account**:
A User's link to an authentication method, holding the secret for that method. Today a User authenticates with a password, so each has a single Account holding it; the concept also allows for additional methods (e.g. an external identity provider). The password on the Account is what a User re-enters to re-confirm their identity before a sensitive change (see Email Change Request).

**Profile**:
The User-editable subset of their own account: name and preferred language. Editing the email address is _not_ part of profile editing — it follows the Email Change flow.

**Email Change Request**:
A standing authorization for a User to move to a new email address. The change only completes while this authorization exists; removing it (see Revoke) prevents completion even if the verification link is clicked. At most one is outstanding per User.
_Avoid_: pending email, shadow row (implementation term).

**Pending Email Change**:
The user-facing state shown while an Email Change Request is outstanding — the target address and when it was requested.

**Revoke**:
Cancelling an outstanding Email Change Request so that completion is _guaranteed_ not to happen, even if the verification link is later clicked. Distinct from the verification token's natural expiry, which merely lets the request lapse on its own.
_Avoid_: cancel (used interchangeably in UI, but Revoke is the precise term for the guarantee).

**Preferred Language**:
The User's chosen UI language, persisted on the User and mirrored to the browser locale on load and on save.

**OAuth Provider**:
open-dpp acting as the identity provider and authorization server for a Trusted Client: a User signs in once with open-dpp, and the Trusted Client receives proof of who they are and may act on their behalf against open-dpp. The inverse of an Account's external identity provider, where open-dpp is the one relying on someone else. Optional per instance; when not configured, open-dpp is nobody's identity provider.

**Trusted Client**:
The single external application an operator has configured to use open-dpp as its OAuth Provider. It is trusted because the operator chose it, so Users are not asked to consent to it. There is at most one per instance, and it cannot be created or changed by Users.
_Not to be confused with_: an API key (a User-minted credential for their own use) or an Account (a User's link to an authentication method).

## Organization & Membership

**Member**:
A User's link to an Organization, carrying a role within it — Owner or Member. A User can be a Member of several Organizations.
_Not to be confused with_: User (the person) or the "member" role (the non-Owner role a Member can hold).

**Owner**:
The privileged Member role of an Organization. Only Owners may change other Members' roles or remove Members.

**Member Removal**:
An Owner ending another User's membership in an Organization. Owners cannot be removed — they must first be demoted to the member role — and no one can remove their own membership this way. A removed Member immediately loses access to the Organization.
_Not to be confused with_: leaving an Organization (self-initiated, a separate concept) or cancelling an Invitation (which ends a pending invite, not a membership).

**Organization Slug**:
better-auth's internal alias of an Organization. It always equals the Organization's id — set at creation and backfilled for older Organizations — is never chosen by a User and never exposed by the API. Organization names therefore need not be unique.

## Usage Caps

**Limit**:
A cap on how much of something an Organization may hold at once: passports, media storage or Members. Room is freed by removing things or by raising the cap.
_Avoid_: quota (see below).

**Quota**:
A cap on how much an Organization may consume within a period, such as AI tokens per month. Consumption starts over with each new period; removing things frees nothing.
_Note_: "Usage quotas" is the title of the page that shows both Limits and Quotas.

## Permalink

**Official Permalink**:
The one Permalink of a passport whose public URL is published to the EU registry as the passport's unique product identifier. A passport with Permalinks always has exactly one. While the passport is a draft the choice can be moved to another Permalink, and deleting the Official Permalink hands the role to the newest remaining one. From publication on the choice is fixed.
_Avoid_: primary Permalink; default Permalink (the one created automatically, which need not stay official).
_Not to be confused with_: a Unique Product Identifier recorded on the passport, which identifies the product but is not itself what the registry receives.

## Data Carrier

**Data Carrier**:
The machine-readable symbol on a product, its packaging or its accompanying documents that leads whoever scans it to a passport. It encodes exactly one Permalink's public URL, so a passport with several Permalinks has several possible Data Carriers. QR code is the symbology it is drawn in today.
_Avoid_: QR code (names the symbology, not the thing), barcode.

**Carrier Export**:
A downloadable file of one Data Carrier, ready to print or embed: the symbol with its quiet zone at a chosen size and quality, together with any text that accompanies it.
_Not to be confused with_: the Data Carrier itself (the symbol, in whatever form) or the code shown on screen in the back office.

## Passport Structure

**Section**:
A top-level grouping of fields in a passport or template; an AAS Submodel.
_Avoid_: Chapter

**Subsection**:
A grouping of fields nested inside a Section or another Subsection; an AAS SubmodelElementCollection.
_Avoid_: Group (reserved for table column groups)

**Table**:
A repeatable set of rows that all share the same columns; an AAS SubmodelElementList.
_Avoid_: Array

**Column**:
A template element inside a Table that defines one field every row of the Table carries.
_Avoid_: Header

**Multi-language text field**:
A field holding one text per language; an AAS MultiLanguageProperty.
_Avoid_: Translatable text, i18n field

## EU Semantics

**Official Template**:
A Template taken from the repository of ready-made templates that an instance's operator has configured. Once imported it belongs to the Organization like any other Template.
_Not to be confused with_: a Template carrying an EU Semantic Marking (a hand-written file can carry one without being official).

**EU Semantic Marking**:
A self-declared record on a Template or Passport of which EU semantic model its content originated from: Product Group, optionally Product Sub-Group, and the versions of the core, group and sub-group models. It states origin only; later edits neither change nor remove it. A Passport takes the marking of the Template it is created from.
_Avoid_: certification, compliance mark, conformance (the marking proves none of these).

**Product Group**:
The broad category of product an EU semantic model applies to, such as batteries, textiles, or iron and steel.

**Product Sub-Group**:
A narrower category within one Product Group, such as electric vehicle, light means of transport or industrial batteries. Each Product Group has its own set of Sub-Groups.

## Challenge Mode

**Challenge Mode**:
A research instrument for moderated usability interviews: while an instance admin has it switched on, **Participants** take **Challenges** and each **Challenge Session** is recorded as a **Replay**. Off by default.
_Avoid_: demo mode, game mode (there are no rewards, points or levels)

**Challenge**:
One predefined scenario for a **Participant**: a **Brief** followed by an ordered list of **Tasks**.
_Not to be confused with_: the code challenge of the OAuth sign-in flow, which is unrelated.

**Brief**:
The short written scenario a **Challenge** opens with.
_Avoid_: intro, story

**Task**:
One goal inside a **Challenge**. A Task says what to achieve, never how.
_Avoid_: step, mission

**Participant**:
The person interviewed in a **Challenge Session**: an invited outsider or a developer of open-dpp.
_Avoid_: tester, player

**Challenge Session**:
One **Participant**'s run through one **Challenge**.
_Avoid_: attempt, playthrough

**Replay**:
The stored recording of a **Challenge Session**, watched by the admins of the instance.
_Avoid_: video, screen recording

**Access Code**:
A one-time code an instance admin issues so that one **Participant** can start one **Challenge Session** of one **Challenge**.
_Avoid_: invite code, password

**Withdrawal**:
A **Participant** taking back their consent to the recording: the **Replay**, their name and every **Task** outcome of their **Challenge Session** are deleted at once, and a Challenge Session that still runs ends. During the session it happens in its own browser; afterwards, from any browser, with the **Access Code** it started with. An instance admin's delete of a Replay deletes the same, but only once the Challenge Session has ended.
_Avoid_: opt-out, cancellation

**Simulated Clock**:
The clock of one **Challenge Session**. It runs at real speed, ahead of real time by however far the **Participant** has moved it forward. Only that Challenge Session sees it, and it never changes the record of when something happened. The Participant moves it one step at a time: an hour, a day or a week. Such a clock step is never a **Task**.
_Avoid_: time travel, fake time
