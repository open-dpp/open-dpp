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
