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

**Tour**:
A guided walk through the application in which the User operates the real controls, one highlighted at a time. It belongs to the User, not to an Organization, and has a version: a User who finished an older version is offered the newer one.

**Tour State**:
How far a User got with one Tour. A Tour the User never started has none; starting or declining it makes it done. It is deleted together with the User.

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

## Mail

**Mail Link**:
The URL a mail gives its recipient for completing a flow: verifying an address, resetting a password, revoking an Email Change Request or accepting an invitation. While mail is off, the Mail Link goes to the server log instead of the recipient's inbox, and an admin hands it over.
_Not to be confused with_: the verification token the link carries (the secret that proves the recipient received the mail).
_Avoid_: action token, mail URL.

## Usage Caps

**Limit**:
A cap on how much of something an Organization may hold at once: media storage or Members. Room is freed by removing things or by raising the cap.
_Avoid_: quota (see below).

**Quota**:
A cap on how much an Organization may consume within a period: AI tokens per month, passports per calendar year. Consumption starts over with each new period. Removing things frees nothing, with one exception: a draft passport deleted in the year it was created no longer counts.
_Note_: "Usage quotas" is the title of the page that shows both Limits and Quotas.

**Usage**:
How much of a Limit or Quota an Organization uses. It is stored on the Organization's policy document.

**Recount**:
Recomputing Usage from the source data.

## Permalink

**Permalink**:
A public address under which a passport is presented. A passport can have several, and deleting one withdraws that address without touching the passport.

**Official Permalink**:
The one Permalink of a passport whose public URL is published to the EU registry as the passport's unique product identifier. A passport with Permalinks always has exactly one. While the passport is a draft the choice can be moved to another Permalink, and deleting the Official Permalink hands the role to the newest remaining one. From publication on the choice is fixed.
_Avoid_: primary Permalink; default Permalink (the one created automatically, which need not stay official).
_Not to be confused with_: a Unique Product Identifier recorded on the passport, which identifies the product but is not itself what the registry receives.

**Custom Domain**:
A subdomain an Organization owns and has pointed to open-dpp, on which only its own passports are shown, always to anonymous visitors. An Organization has at most one. It is reserved for the Organization as soon as it is entered, and becomes active once open-dpp is reached over it with HTTPS. From then on, new public URLs use it.
_Not to be confused with_: the base URL for passports, an address the Organization runs itself and that leads to open-dpp in a way open-dpp knows nothing about.

## Passport & Media

**Permalink-gated Media**:
A passport's media as the public can reach it: only through one of that passport's Permalinks, so access ends when the Permalink is deleted or the passport is unpublished. A Member of the owning Organization can reach a draft's media the same way.
_Not to be confused with_: a Member's own media access inside the Organization, which needs no Permalink.

**Referenced Media**:
A media item a passport points at, as the value of a File element or as a default thumbnail of one of its shells. Only Referenced Media that the passport's Organization owns is reachable through the passport's Permalinks; a pointer at another Organization's media resolves to nothing.
_Avoid_: attached file, linked media.

**Organization Logo**:
The one media item an Organization designates in its branding. It is the only media an Organization exposes to the public on its own, without a Permalink.
_Not to be confused with_: the instance logo (the deployment's default branding shown when an Organization has none).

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
