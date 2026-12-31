import { z } from "zod";
import { BrandingDtoSchema } from "../branding/branding.dto";
import { Gs1DataAttributesSchema } from "../unique-product-identifiers/gs1/gs1-data-attributes.dto";
import { PassportDtoSchema } from "../passports/passport.dto";
import { PresentationConfigurationDtoSchema } from "../presentation-configurations/presentation-configuration.dto";
import { DateTimeSchema } from "../digital-product-document/digital-product-document.schemas";
import { PagingMetadataDtoSchema } from "../shared/pagination.dto";
import { PermalinkBaseUrlSchema } from "../shared/permalink-base-url.schema";

/** Reserved from the start, so no stored permalink has one of them. */
const ALWAYS_RESERVED_SLUGS: readonly string[] = ["new", "edit"];

/**
 * Slugs no permalink can be given. On a custom domain a slug is the first part of the path, where
 * "api", "assets" and "gs1" lead to something else.
 */
export const PERMALINK_RESERVED_SLUGS: readonly string[] = [
  ...ALWAYS_RESERVED_SLUGS,
  "api",
  "assets",
  "gs1",
];

export const PermalinkSlugSchema = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/)
  .refine((slug) => !/^\d+$/.test(slug), { error: "Slug cannot be numeric-only" })
  .refine((slug) => !ALWAYS_RESERVED_SLUGS.includes(slug), { error: "Slug is reserved" });

export type PermalinkSlug = z.infer<typeof PermalinkSlugSchema>;

/**
 * A slug in a request. Stricter than {@link PermalinkSlugSchema}, because a permalink that got its
 * slug before that slug was reserved must still load.
 */
export const PermalinkNewSlugSchema = PermalinkSlugSchema.refine(
  (slug) => !PERMALINK_RESERVED_SLUGS.includes(slug),
  { error: "Slug is reserved" },
);

export const PermalinkSchema = z.union([z.uuid(), PermalinkSlugSchema]);

export const PermalinkPublishedUrlSchema = z.string().url().max(2048);
export type PermalinkPublishedUrl = z.infer<typeof PermalinkPublishedUrlSchema>;

export const PermalinkKind = {
  OPEN_DPP: "open-dpp",
  GS1_LINK: "gs1-link",
} as const;

export const LEGACY_PERMALINK_KIND = "presentation" as const;

export type PermalinkKindType = (typeof PermalinkKind)[keyof typeof PermalinkKind];

export const PermalinkKindSchema = z.enum([PermalinkKind.OPEN_DPP, PermalinkKind.GS1_LINK]);

const PermalinkInvariantsOpenDppSchema = z
  .object({
    kind: z.literal(PermalinkKind.OPEN_DPP),
    passportId: z.uuid(),
    presentationConfigurationId: z.uuid().nullish(),
    uniqueProductIdentifierId: z.uuid().nullish(),
    slug: PermalinkSlugSchema.nullish(),
    baseUrl: PermalinkBaseUrlSchema.nullable().optional(),
  })
  .strict();

const PermalinkInvariantsGs1LinkSchema = z.object({
  kind: z.literal(PermalinkKind.GS1_LINK),
  passportId: z.uuid(),
  uniqueProductIdentifierId: z.uuid(),
  presentationConfigurationId: z.uuid().nullable(),
  gs1DataAttributes: Gs1DataAttributesSchema.nullable().optional(),
  slug: PermalinkSlugSchema.nullish(),
  baseUrl: PermalinkBaseUrlSchema.nullable().optional(),
});

export const PermalinkInvariantsSchema = z.discriminatedUnion("kind", [
  PermalinkInvariantsOpenDppSchema,
  PermalinkInvariantsGs1LinkSchema,
]);

export const PermalinkDtoSchema = z
  .object({
    id: z.uuid(),
    kind: PermalinkKindSchema.default(PermalinkKind.OPEN_DPP),
    passportId: z.uuid(),
    slug: PermalinkSlugSchema.nullable(),
    baseUrl: PermalinkBaseUrlSchema.nullish(),
    publishedUrl: PermalinkPublishedUrlSchema.nullish(),
    presentationConfigurationId: z.uuid().nullable(),
    uniqueProductIdentifierId: z.uuid().nullable().default(null),
    gs1DataAttributes: Gs1DataAttributesSchema.nullable().default(null),
    isOfficial: z.boolean().default(false),
    createdAt: DateTimeSchema,
    updatedAt: DateTimeSchema,
  })
  .check((ctx) => {
    const { kind, uniqueProductIdentifierId, gs1DataAttributes } = ctx.value;

    if (kind === PermalinkKind.GS1_LINK) {
      if (uniqueProductIdentifierId == null) {
        ctx.issues.push({
          code: "custom",
          input: ctx.value,
          message: 'A gs1-link permalink requires a non-null "uniqueProductIdentifierId"',
          path: ["uniqueProductIdentifierId"],
        });
      }
    } else if (kind === PermalinkKind.OPEN_DPP) {
      if (gs1DataAttributes != null) {
        ctx.issues.push({
          code: "custom",
          input: ctx.value,
          message: 'An open-dpp permalink must have "gs1DataAttributes" = null',
          path: ["gs1DataAttributes"],
        });
      }
    }
  })
  .meta({ id: "Permalink" });

export type PermalinkDto = z.infer<typeof PermalinkDtoSchema>;

export const PermalinkFallbackBaseUrlSourceSchema = z.enum([
  "custom-domain",
  "branding",
  "instance",
]);
export type PermalinkFallbackBaseUrlSource = z.infer<typeof PermalinkFallbackBaseUrlSourceSchema>;

export const PermalinkPublicDtoSchema = PermalinkDtoSchema.extend({
  publicUrl: z.string().url(),
  fallbackBaseUrl: PermalinkBaseUrlSchema,
  fallbackBaseUrlSource: PermalinkFallbackBaseUrlSourceSchema,
}).meta({ id: "PermalinkPublic" });

export type PermalinkPublicDto = z.infer<typeof PermalinkPublicDtoSchema>;

export const PermalinkListDtoSchema = z.array(PermalinkPublicDtoSchema);
export type PermalinkListDto = z.infer<typeof PermalinkListDtoSchema>;

export const PermalinkPaginationDtoSchema = z
  .object({
    ...PagingMetadataDtoSchema.shape,
    result: PermalinkPublicDtoSchema.array(),
  })
  .meta({ id: "Permalinks" });

export type PermalinkPaginationDto = z.infer<typeof PermalinkPaginationDtoSchema>;

export const PermalinkMetadataDtoSchema = z.object({
  passportId: z.uuid(),
  organizationId: z.string().min(1),
  templateId: z.uuid().nullish(),
});

export type PermalinkMetadataDto = z.infer<typeof PermalinkMetadataDtoSchema>;

const MakeOfficialSchema = z.boolean().optional().meta({
  description:
    "Whether the new permalink becomes the official one of its passport. Omitted or true on a draft: it does. False on a draft: the current official permalink stays. The first permalink of a passport is always official. On a published or archived passport the official permalink cannot change: true is rejected with 409 if the passport already has one.",
});

const PermalinkCreateOpenDppSchema = z
  .object({
    kind: z.literal(PermalinkKind.OPEN_DPP),
    passportId: z.uuid(),
    presentationConfigurationId: z.uuid().nullish(),
    uniqueProductIdentifierId: z.uuid().nullish(),
    slug: PermalinkNewSlugSchema.nullish(),
    baseUrl: PermalinkBaseUrlSchema.nullable().optional(),
    makeOfficial: MakeOfficialSchema,
  })
  .strict();

const PermalinkCreateGs1LinkSchema = z.object({
  kind: z.literal(PermalinkKind.GS1_LINK),
  passportId: z.uuid(),
  uniqueProductIdentifierId: z.uuid(),
  presentationConfigurationId: z.uuid().nullable().optional(),
  gs1DataAttributes: Gs1DataAttributesSchema.nullable().optional(),
  slug: PermalinkNewSlugSchema.nullish(),
  baseUrl: PermalinkBaseUrlSchema.nullable().optional(),
  makeOfficial: MakeOfficialSchema,
});

export const PermalinkCreateRequestSchema = z
  .discriminatedUnion("kind", [PermalinkCreateOpenDppSchema, PermalinkCreateGs1LinkSchema])
  .meta({ id: "PermalinkCreateRequest" });

export type PermalinkCreateRequest = z.infer<typeof PermalinkCreateRequestSchema>;

export const PermalinkUpdateRequestSchema = z
  .object({
    slug: PermalinkNewSlugSchema.nullish(),
    baseUrl: PermalinkBaseUrlSchema.nullish(),
    gs1DataAttributes: Gs1DataAttributesSchema.nullish(),
    presentationConfigurationId: z.uuid().nullish(),
  })
  .meta({ id: "PermalinkUpdateRequest" });

export type PermalinkUpdateRequest = z.infer<typeof PermalinkUpdateRequestSchema>;

export const PassportPermalinkBundleDtoSchema = z
  .object({
    passport: PassportDtoSchema,
    branding: BrandingDtoSchema,
    presentationConfiguration: PresentationConfigurationDtoSchema.nullable(),
    publicUrl: z.string().url(),
  })
  .meta({ id: "PassportPermalinkBundle" });

export type PassportPermalinkBundleDto = z.infer<typeof PassportPermalinkBundleDtoSchema>;
