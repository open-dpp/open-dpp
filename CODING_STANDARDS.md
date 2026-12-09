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
