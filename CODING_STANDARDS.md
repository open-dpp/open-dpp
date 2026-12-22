# Coding Standards

## Frontend

### Keep logic out of components

Prefer to put code with a lot of logic into a composable or a Pinia store with its own test, rather
than into a Vue component.

- **Move it** when the code branches, handles errors, validates input, calls the API or manages
  state that changes over several steps.
- **Leave it in the component** when it only wires things up: props, emits, template refs and
  handing a composable's or store's values to the template.
- **Composable or store:** use a composable for state that belongs to one component instance, and a
  store for state that several parts of the app share.
- **Test the logic where it lives:** the composable or store has a spec next to it
  (`member-invitation.ts` and `member-invitation.spec.ts` in `apps/client/src/composables/`).

### Loading and error state of an API call

Use `useAsyncState` from `@vueuse/core` for the state of an API call that a composable shows, rather
than hand-written `ref`s and `try`/`finally` (`passport-permalinks.ts` in
`apps/client/src/composables/`).

- **Names:** expose `isLoading` as `loading` (for an action, as what it does, such as `resending`),
  `isReady` as `loaded` and `state` under the name of what it holds. `isLoading` starts `false`, so
  a template that must wait for the first load uses `loaded`, which stays `false` after a failed
  call.
- **Call it through a function:** pass `immediate: false` and wrap `execute` in a named function.
  The first parameter of `execute` is a delay, so handing it to an event directly would read the
  event as one.
- **Errors:** pass an `onError` that calls `errorHandlingStore.logErrorWithNotification`, unless the
  call already reports its errors (a repository or store that notifies).
- **Overlapping calls:** only the latest call updates the state and the flags, but every call
  reaches the server and its error reaches `onError`. Guard a call that must not run twice, such as
  sending a mail, with `if (loading.value) return`.
- **Keep it hand-written** when overlapping calls must be merged into one, when a reply after a
  logout or after leaving the view must be dropped with its error, or when the reply goes into a
  store rather than into the composable. Say why in a comment (`checking` in
  `organization-creation-access.ts`).

### Mark what a Replay must not show

Challenge Mode records what a Participant sees as a **Replay** (see `GLOSSARY.md`). The recorder
masks every input value and blocks every image and file input by itself, but it records text as the
page shows it.

- **Mask** text that shows who someone is, such as a name, an email address or an uploaded file's
  name: put `data-replay-mask` on the element around it (`Username.vue` in
  `apps/client/src/components/profile/`).
- **Release** input values only in the Passport and Template editors, with `data-replay-release`
  (`AasEditorDrawer.vue` in `apps/client/src/components/aas/`). Never release anything else.
- **The rules** live in `apps/client/src/lib/replay-recording.ts`.

## Backend

### Business rules live in the domain

Put a rule that decides whether something may happen into the domain class it is about, rather than
into a service, a repository or a controller. This carries the rule in `CLAUDE.md` that state
changes go through domain methods over to the checks that come before them.

- **Facts as parameters:** the domain method gets what it decides on (a role, whether an email
  address is verified) as parameters and reads nothing itself, so its spec needs no database and
  no Nest module.
- **Refuse with a domain error:** throw `ForbiddenError`, `ValueError`, `NotFoundError` or
  `ConflictError` from `@open-dpp/exception`, never a Nest `HttpException`. Name a method that
  refuses by throwing `assert…` (`assertMayCreateOrganization` in `instance-settings.ts`,
  `assertStructureEditable` in `passport.ts`).
- **The service orchestrates:** it loads the entity and the facts, calls the domain method and
  saves the result, without branching on the rule itself. What to do when a fact cannot be loaded
  (a missing entity, a failed query) stays in the service.
- **Repositories only read and write:** they do not decide whether a change is allowed.
- **Test the rule where it lives:** every combination goes into the domain class's spec; the
  service spec covers what the service adds.

### Crockford objects mirror the backend's domain objects

Response DTOs are usually the plain form of a backend domain object, such as a submodel element.
Give that object a counterpart in the client: a `makeX(dto)` factory that returns a record of
closures, without `class` or `this`. Operations on the DTO are methods of it, as they are in the
backend (`makeSubmodelElement` in `apps/client/src/lib/submodel-element.ts`).

```ts
// Instead of checking the model type at every call site
makeSubmodelElement(element).isContainer();

// Instead of toValueOnlyTexts(texts)
makeLanguageText(texts).toValueOnlyRepresentation();
```

- **Use one** for logic that derives, checks or converts something about a response DTO or a part of
  it. Other values with their own behaviour qualify too (`makeDayPeriod`).
- **Don't use one** for a function that has no value of its own to wrap, for wiring such as event
  handlers, or for state that changes over time (use a composable or store).
- **Mirror the domain:** name the object and its methods in the backend's terms (see `GLOSSARY.md`),
  and add a method to the existing object instead of writing a loose helper next to it.
- **Keep it immutable:** a method that changes something returns a new object.
- **Keep data plain:** props, store state and request bodies hold DTOs, not Crockford objects. Wrap
  a DTO where its logic is needed.
- **Test it** in a spec next to its module.

## Templates and passports

### Share code between templates and passports

Templates and passports are both digital product documents and often need the same behaviour. Where
reasonable, write that logic once in `apps/main/src/digital-product-document/` and use it from both,
instead of copying it into `templates/` and `passports/`. This applies to tests too: shared test code
goes in a `*.test-helpers.ts` file.

Share what has to stay the same for both. Code that only looks alike but follows different rules stays
separate.

If you are unsure whether or how to share something, ask before doing it, and include a suggestion.

## Zod schemas

### Name each nested object schema

Give every nested object its own named `<Name>Schema`, infer its type from that schema, and build the
parent schema from the named ones. Do not define nested objects inline and then derive their types by
indexing the parent type (`Parent["child"]`).

```ts
// Do
const ProductGroupSchema = z.strictObject({
  code: ProductGroupDtoEnum,
  version: EuSemanticVersionDtoEnum,
});
type ProductGroup = z.infer<typeof ProductGroupSchema>;

const EuSemanticSchema = z.strictObject({
  productGroup: ProductGroupSchema,
});

// Don't
const EuSemanticSchema = z.strictObject({
  productGroup: z.strictObject({
    code: ProductGroupDtoEnum,
    version: EuSemanticVersionDtoEnum,
  }),
});
type ProductGroup = z.infer<typeof EuSemanticSchema>["productGroup"];
```
