# Coding Standards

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
