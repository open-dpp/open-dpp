import { BrandingDtoSchema } from "@open-dpp/dto";
import { z } from "zod";
import { HTTPCode } from "./http.codes";
import { ContentType } from "./content.types";

const tag = "branding";

const orgaIdHeader = { $ref: "#/components/parameters/OrganizationIdHeader" };

const logoMediaIdParamSchema = z.string().meta({
  description: "Id of the media designated as the organization's branding logo",
  param: { in: "path", name: "mediaId" },
});

export const brandingPaths = {
  "/branding": {
    get: {
      tags: [tag],
      parameters: [orgaIdHeader],
      summary: "Returns branding configuration for the current organization",
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: BrandingDtoSchema },
          },
        },
      },
    },
    put: {
      tags: [tag],
      parameters: [orgaIdHeader],
      summary: "Creates or updates branding configuration for the current organization",
      requestBody: {
        content: {
          [ContentType.JSON]: { schema: BrandingDtoSchema },
        },
      },
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: BrandingDtoSchema },
          },
        },
      },
    },
  },
  "/branding/instance": {
    get: {
      tags: [tag],
      summary: "Returns default instance branding configuration",
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: BrandingDtoSchema },
          },
        },
      },
    },
  },
  "/branding/instance/logo": {
    get: {
      tags: [tag],
      summary: "Returns default instance branding logo image",
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.PNG]: {
              schema: { type: "string", format: "binary" },
            },
            [ContentType.JPEG]: {
              schema: { type: "string", format: "binary" },
            },
            [ContentType.WEBP]: {
              schema: { type: "string", format: "binary" },
            },
            [ContentType.GIF]: {
              schema: { type: "string", format: "binary" },
            },
            [ContentType.SVG]: {
              schema: { type: "string", format: "binary" },
            },
          },
        },
      },
    },
  },
  "/branding/logo/{mediaId}": {
    get: {
      tags: [tag],
      summary:
        "Public organization logo image. Anonymous, but serves the media only when it is its owning organization's branding logo.",
      parameters: [logoMediaIdParamSchema],
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.PNG]: {
              schema: { type: "string", format: "binary" },
            },
            [ContentType.JPEG]: {
              schema: { type: "string", format: "binary" },
            },
            [ContentType.WEBP]: {
              schema: { type: "string", format: "binary" },
            },
            [ContentType.SVG]: {
              schema: { type: "string", format: "binary" },
            },
          },
        },
        [HTTPCode.NOT_FOUND]: {
          description:
            "The media does not exist, is not its owning organization's branding logo, or is not an image.",
          content: {
            [ContentType.JSON]: {
              schema: {
                type: "object",
                properties: {
                  error: { type: "string", example: "Logo not found" },
                },
                required: ["error"],
              },
            },
          },
        },
      },
    },
  },
};
