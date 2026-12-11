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
