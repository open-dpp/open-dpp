import type { INestApplication } from "@nestjs/common";
import { OpenAPIObject, SwaggerModule } from "@nestjs/swagger";
import { createDocument } from "zod-openapi";
import { digitalProductDocumentPaths } from "./digital-product-document.paths";
import { brandingPaths } from "./branding.path";
import { customDomainPaths } from "./custom-domain.paths";
import { apiKeyPaths } from "./api-key.paths";
import { userPaths } from "./user.paths";
import { organizationsPaths } from "./organization.paths";
import { presentationConfigurationPaths } from "./presentation-configuration.paths";
import { permalinkPaths } from "./permalink.paths";
import { bulkImportPaths } from "./bulk-import.paths";
import { uniqueProductIdentifierPaths } from "./unique-product-identifier.paths";
import { policyPaths } from "./policy.paths";
import { guestAccessPaths } from "./guest-access.paths";
import { LatestApiVersionWithPrefixDto } from "@open-dpp/dto";

const document = createDocument({
  openapi: "3.1.0",
  info: {
    title: "open-dpp API",
    version: LatestApiVersionWithPrefixDto,
  },
  servers: [
    {
      url: `https://cloud.open-dpp.de/api/${LatestApiVersionWithPrefixDto}`,
      description: "Production server",
    },
    {
      url: `https://demo.open-dpp.de/api/${LatestApiVersionWithPrefixDto}`,
      description: "Test server",
    },
    {
      url: `http://localhost:3000/api/${LatestApiVersionWithPrefixDto}`,
      description: "Local development server",
    },
  ],
  paths: {
    ...digitalProductDocumentPaths,
    ...brandingPaths,
    ...customDomainPaths,
    ...userPaths,
    ...apiKeyPaths,
    ...organizationsPaths,
    ...presentationConfigurationPaths,
    ...permalinkPaths,
    ...bulkImportPaths,
    ...uniqueProductIdentifierPaths,
    ...policyPaths,
    ...guestAccessPaths,
  },
  components: {
    parameters: {
      OrganizationIdHeader: {
        name: "x-open-dpp-organization-id",
        in: "header",
        required: true,
        schema: {
          type: "string",
        },
        example: "690cf22459cdae7ce188c1f8",
        description: "Organization identifier",
      },
    },
    securitySchemes: {
      apiKeyAuth: {
        type: "apiKey",
        in: "header",
        name: "x-api-key",
        description: "API Key passed in the x-api-key header",
      },
      sessionAuth: {
        type: "apiKey",
        in: "cookie",
        name: "better-auth.session_token",
        description: "Browser session cookie issued by better-auth",
      },
      customDomainsListToken: {
        type: "http",
        scheme: "bearer",
        description: "The token set as OPEN_DPP_CUSTOM_DOMAINS_LIST_TOKEN",
      },
    },
  },
});

export function buildOpenApiDocumentation(): OpenAPIObject {
  return JSON.parse(JSON.stringify(document)) as unknown as OpenAPIObject;
}

export function addSwaggerToApp(app: INestApplication, openApiDoc: OpenAPIObject) {
  SwaggerModule.setup("api", app, openApiDoc, { jsonDocumentUrl: "api.json" });
}
