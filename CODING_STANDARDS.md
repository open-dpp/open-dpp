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
