import {
  CustomDomainListDtoSchema,
  CustomDomainRequestSchema,
  CustomDomainSettingsDtoSchema,
} from "@open-dpp/dto";
import { z } from "zod";
import { ContentType } from "./content.types";
import { HTTPCode } from "./http.codes";

const tag = "custom-domains";
const security = [{ apiKeyAuth: [] }];
const orgaIdHeader = { $ref: "#/components/parameters/OrganizationIdHeader" };

const hostname = z.string().meta({
  description: "The hostname, without https:// or a path",
  example: "passports.example.com",
});

const settingsResponse = {
  content: {
    [ContentType.JSON]: { schema: CustomDomainSettingsDtoSchema },
  },
};

const notAllowedResponse = {
  description:
    "The caller is neither an owner of the organization nor an instance admin, or this instance does not offer custom domains",
};

const noCustomDomainResponse = { description: "The organization has no custom domain" };

export const customDomainPaths = {
  "/custom-domain": {
    get: {
      tags: [tag],
      summary: "Returns the custom domain of the current organization",
      description:
        "The custom domain is the organization's own hostname, which shows its passports and nothing else.",
      parameters: [orgaIdHeader],
      responses: {
        [HTTPCode.OK]: settingsResponse,
      },
      security,
    },
    put: {
      tags: [tag],
      summary: "Reserves a custom domain for the current organization",
      description:
        "The hostname is reserved right away. If the organization has a custom domain already, `replaces` has to name it; published links under that domain stop working. The new one becomes active once its CNAME entry points to `targetHostname` and an HTTPS request over it has reached open-dpp, see `POST /custom-domain/check`.",
      parameters: [orgaIdHeader],
      requestBody: {
        required: true,
        content: {
          [ContentType.JSON]: { schema: CustomDomainRequestSchema },
        },
      },
      responses: {
        [HTTPCode.OK]: settingsResponse,
        [HTTPCode.BAD_REQUEST]: {
          description: "The hostname is not a subdomain or belongs to this instance",
        },
        [HTTPCode.FORBIDDEN]: notAllowedResponse,
        [HTTPCode.CONFLICT]: {
          description:
            "Another organization uses the hostname, or the custom domain of the organization is not the one in `replaces`",
        },
      },
      security,
    },
    delete: {
      tags: [tag],
      summary: "Removes the custom domain of the current organization",
      description:
        "Published links under the domain stop working, and another organization can reserve it.",
      parameters: [orgaIdHeader, hostname.meta({ param: { in: "query", name: "hostname" } })],
      responses: {
        [HTTPCode.NO_CONTENT]: { description: "The custom domain is removed" },
        [HTTPCode.BAD_REQUEST]: { description: "The hostname is missing or invalid" },
        [HTTPCode.FORBIDDEN]: {
          description: "The caller is neither an owner of the organization nor an instance admin",
        },
        [HTTPCode.NOT_FOUND]: noCustomDomainResponse,
        [HTTPCode.CONFLICT]: {
          description: "The custom domain of the organization is not the given hostname",
        },
      },
      security,
    },
  },
  "/custom-domain/check": {
    post: {
      tags: [tag],
      summary: "Checks the DNS entry and HTTPS of the custom domain now",
      description:
        "Activates the domain when both checks pass. An active domain stays active when a check fails; `checks` tells what is wrong.",
      parameters: [orgaIdHeader],
      responses: {
        [HTTPCode.OK]: settingsResponse,
        [HTTPCode.FORBIDDEN]: { description: "This instance does not offer custom domains" },
        [HTTPCode.NOT_FOUND]: noCustomDomainResponse,
      },
      security,
    },
  },
  "/custom-domains": {
    get: {
      tags: [tag],
      summary: "Lists the custom domains of all organizations that need a certificate",
      description:
        "For a reverse proxy that is configured from a list. Holds a domain once its DNS entry points to this instance. An active domain stays in the list if its DNS entry breaks later. Needs the token from `OPEN_DPP_CUSTOM_DOMAINS_LIST_TOKEN` as bearer token.",
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: CustomDomainListDtoSchema },
          },
        },
        [HTTPCode.UNAUTHORIZED]: { description: "The bearer token is missing or wrong" },
        [HTTPCode.NOT_FOUND]: { description: "The instance has no token configured" },
      },
      security: [{ customDomainsListToken: [] }],
    },
  },
  "/custom-domains/check": {
    get: {
      tags: [tag],
      summary: "Answers whether a certificate may be issued for a hostname",
      description:
        "For a reverse proxy that gets certificates on demand. Needs no authentication. Only the status code matters.",
      parameters: [hostname.meta({ param: { in: "query", name: "domain" } })],
      responses: {
        [HTTPCode.OK]: {
          description:
            "The hostname is a custom domain whose DNS entry points to this instance, or an active one",
        },
        [HTTPCode.NOT_FOUND]: { description: "Any other hostname" },
      },
      security: [],
    },
  },
  "/custom-domains/{hostname}": {
    delete: {
      tags: [tag],
      summary: "Takes a custom domain away from the organization that has it",
      description: "Only instance admins may call this.",
      parameters: [hostname.meta({ param: { in: "path", name: "hostname" } })],
      responses: {
        [HTTPCode.NO_CONTENT]: { description: "The custom domain is removed" },
        [HTTPCode.FORBIDDEN]: { description: "The caller is not an instance admin" },
        [HTTPCode.NOT_FOUND]: { description: "No organization uses the hostname" },
      },
      security,
    },
  },
};
