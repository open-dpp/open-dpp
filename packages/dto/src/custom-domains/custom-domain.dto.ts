/// <reference lib="dom" />
import { z } from "zod";

const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
// At least three labels: a CNAME cannot stand at the top of a domain, so "acme.com" can never work.
// The last label starts with a letter, which also rules out IP addresses.
const SUBDOMAIN_PATTERN = new RegExp(`^(?:${LABEL}\\.){2,}[a-z](?:[a-z0-9-]{0,61}[a-z0-9])$`);
const HOSTNAME_CHARACTERS = /^[^\s/:@?#\\%]+$/;

/**
 * The form a hostname is stored and compared in: lower case, without the trailing dot of a
 * DNS name, and with letters like "ü" in their ASCII (punycode) form.
 */
export function canonicaliseHostname(value: string): string {
  const trimmed = value.trim().replace(/\.$/, "");
  if (!HOSTNAME_CHARACTERS.test(trimmed)) {
    return trimmed;
  }
  try {
    return new URL(`https://${trimmed}`).hostname;
  } catch {
    return trimmed;
  }
}

export const CustomDomainHostnameSchema = z
  .string()
  .overwrite(canonicaliseHostname)
  .max(253)
  .regex(SUBDOMAIN_PATTERN, {
    error: "must be a subdomain such as passports.example.com, without https:// or a path",
  });

export type CustomDomainHostname = z.infer<typeof CustomDomainHostnameSchema>;

export const CustomDomainStatus = {
  /** The DNS entry does not point to the instance yet. */
  PENDING_DNS: "pending-dns",
  /** The DNS entry is correct, but no HTTPS request has reached open-dpp over the domain yet. */
  PENDING_HTTPS: "pending-https",
  /** The domain serves the organization's passports and is used for new links. */
  ACTIVE: "active",
} as const;

export const CustomDomainStatusSchema = z.enum(CustomDomainStatus);
export type CustomDomainStatusType = z.infer<typeof CustomDomainStatusSchema>;

export const CustomDomainDtoSchema = z
  .object({
    hostname: z.string(),
    status: CustomDomainStatusSchema,
    publishedLinkCount: z.number().int().min(0).meta({
      description: "Published links under this domain. They stop working once it is removed.",
    }),
  })
  .meta({ id: "CustomDomain" });

export type CustomDomainDto = z.infer<typeof CustomDomainDtoSchema>;

export const CustomDomainChecksDtoSchema = z
  .object({
    dnsPassed: z.boolean(),
    dnsRecords: z.array(z.string()).meta({
      description: "Where the domain points to right now: its CNAME, or else its IP addresses",
    }),
    httpsPassed: z.boolean().meta({
      description: "Always false while the DNS check fails, because HTTPS is not tried then",
    }),
  })
  .meta({ id: "CustomDomainChecks" });

export type CustomDomainChecksDto = z.infer<typeof CustomDomainChecksDtoSchema>;

export const CustomDomainSettingsDtoSchema = z
  .object({
    enabled: z.boolean().meta({ description: "Whether this instance offers custom domains" }),
    targetHostname: z.string().meta({ description: "The hostname the CNAME has to point to" }),
    customDomain: CustomDomainDtoSchema.nullable(),
    checks: CustomDomainChecksDtoSchema.nullable().meta({
      description: "Only set in the answer to a request that ran the checks",
    }),
  })
  .meta({ id: "CustomDomainSettings" });

export type CustomDomainSettingsDto = z.infer<typeof CustomDomainSettingsDtoSchema>;

export const CustomDomainRequestSchema = z
  .object({
    hostname: CustomDomainHostnameSchema,
    replaces: CustomDomainHostnameSchema.nullable().default(null).meta({
      description:
        "The custom domain the organization gives up for this one. Left out or null if it has none.",
    }),
  })
  .meta({ id: "CustomDomainRequest" });

export type CustomDomainRequest = z.infer<typeof CustomDomainRequestSchema>;

/** Names the custom domain to remove, so that none is removed that took its place meanwhile. */
export const CustomDomainReleaseQuerySchema = z.object({ hostname: CustomDomainHostnameSchema });

export type CustomDomainReleaseQuery = z.infer<typeof CustomDomainReleaseQuerySchema>;

export const CustomDomainListEntryDtoSchema = z.object({
  id: z.string(),
  hostname: z.string(),
});

export const CustomDomainListDtoSchema = z.object({
  inputs: z.array(CustomDomainListEntryDtoSchema),
});

export type CustomDomainListDto = z.infer<typeof CustomDomainListDtoSchema>;
