# Coding Standards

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
