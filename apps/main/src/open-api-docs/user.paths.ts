import {
  CreateUserDtoSchema,
  DeleteMeDtoSchema,
  InvitationResponseSchema,
  MeDtoSchema,
  RequestEmailChangeDtoSchema,
  ResendVerificationEmailDtoSchema,
  SetUserRoleDtoSchema,
  TourDtoEnum,
  TourProgressDtoSchema,
  TourStateDtoSchema,
  UpdateProfileDtoSchema,
  UserDtoSchema,
} from "@open-dpp/dto";
import { z } from "zod";
import { IdParamSchema } from "../aas/presentation/aas.decorators";
import { InvitationStatusQueryParamSchema } from "../identity/users/presentation/users.decorators";
import { HTTPCode } from "./http.codes";
import { ContentType } from "./content.types";

const tag = "users";

// Revoke shapes mirror revoke-email-change.controller.ts; they were never
// promoted to @open-dpp/dto, so they live inline like the query-param schemas.
const RevokeEmailChangeBodySchema = z.object({ token: z.string() });
const RevokeResultSchema = z.object({ status: z.enum(["ok", "invalid", "error"]) });
const RevokeInfoSchema = z.object({ valid: z.boolean(), newEmail: z.string().optional() });
const RevokeTokenQueryParamSchema = z.string().meta({
  description: "Signed revoke token from the email link",
  param: { in: "query", name: "token" },
});

const TourParamSchema = TourDtoEnum.meta({
  description: "The guided tour",
  param: { in: "path", name: "tour" },
});

export const userPaths = {
  "/users": {
    post: {
      tags: [tag],
      summary: "Creates a new user",
      description: "Admin only.",
      requestBody: {
        required: true,
        content: {
          [ContentType.JSON]: { schema: CreateUserDtoSchema },
        },
      },
      responses: {
        [HTTPCode.CREATED]: {
          content: {
            [ContentType.JSON]: { schema: UserDtoSchema },
          },
        },
      },
    },
  },
  "/users/me": {
    get: {
      tags: [tag],
      summary: "Returns the current user with any pending email change",
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: MeDtoSchema },
          },
        },
      },
    },
    patch: {
      tags: [tag],
      summary: "Updates the current user's profile",
      requestBody: {
        required: true,
        content: {
          [ContentType.JSON]: { schema: UpdateProfileDtoSchema },
        },
      },
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: MeDtoSchema },
          },
        },
      },
    },
    delete: {
      tags: [tag],
      summary: "Deletes the current user's account",
      description:
        "Immediate and irreversible. Removes the user, their sessions, memberships, api keys and invitations; organizations and passports stay. Requires a browser session and is rate limited to 3 requests per hour per user/IP.",
      requestBody: {
        required: true,
        content: {
          [ContentType.JSON]: { schema: DeleteMeDtoSchema },
        },
      },
      responses: {
        [HTTPCode.NO_CONTENT]: {
          description: "The account was deleted and the session cookie cleared",
        },
        [HTTPCode.BAD_REQUEST]: { description: "The password is wrong" },
        [HTTPCode.FORBIDDEN]: {
          description: "Api keys and Trusted Client access tokens cannot delete an account.",
        },
        [HTTPCode.TOO_MANY_REQUESTS]: { description: "More than 3 tries in an hour" },
      },
      // an api key or an access token is refused (403); browser session only
      security: [{ sessionAuth: [] }],
    },
  },
  "/users/me/tours": {
    get: {
      tags: [tag],
      summary: "Returns how far the current user got with the guided tours",
      description: "A tour the user has not started is missing from the list.",
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: TourStateDtoSchema.array() },
          },
        },
      },
    },
  },
  "/users/me/tours/{tour}": {
    put: {
      tags: [tag],
      summary: "Saves how far the current user got with a guided tour",
      description:
        "The progress of an older version than the saved one changes nothing; the response holds the saved state.",
      parameters: [TourParamSchema],
      requestBody: {
        required: true,
        content: {
          [ContentType.JSON]: { schema: TourProgressDtoSchema },
        },
      },
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: TourStateDtoSchema },
          },
        },
      },
    },
  },
  "/users/me/email-change": {
    post: {
      tags: [tag],
      summary: "Requests a change of the current user's email address",
      description: "Rate limited to 3 requests per hour per user/IP.",
      requestBody: {
        required: true,
        content: {
          [ContentType.JSON]: { schema: RequestEmailChangeDtoSchema },
        },
      },
      responses: {
        [HTTPCode.ACCEPTED]: {
          content: {
            [ContentType.JSON]: { schema: MeDtoSchema },
          },
        },
      },
    },
    delete: {
      tags: [tag],
      summary: "Cancels the current user's pending email change",
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: MeDtoSchema },
          },
        },
      },
    },
  },
  "/users/email-change/revoke": {
    post: {
      tags: [tag],
      summary: "Revokes a pending email change via a signed token",
      description:
        "Anonymous. POST (not GET) so mail link-scanners cannot auto-cancel a pending change by prefetching the link.",
      requestBody: {
        required: true,
        content: {
          [ContentType.JSON]: { schema: RevokeEmailChangeBodySchema },
        },
      },
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: RevokeResultSchema },
          },
        },
      },
    },
  },
  "/users/email-change/revoke/info": {
    get: {
      tags: [tag],
      summary: "Returns context for a pending email change revoke token",
      description: "Anonymous. Side-effect-free lookup used by the confirmation page.",
      parameters: [RevokeTokenQueryParamSchema],
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: RevokeInfoSchema },
          },
        },
      },
    },
  },
  "/users/me/resend-verification-email": {
    post: {
      tags: [tag],
      summary: "Resends the verification email of the current user",
      description:
        "The body is optional. With a callback path, the link of the mail leads to that page of " +
        "this application once the address is verified, e.g. back to an invitation.",
      requestBody: {
        content: {
          [ContentType.JSON]: { schema: ResendVerificationEmailDtoSchema },
        },
      },
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: UserDtoSchema },
          },
        },
        [HTTPCode.BAD_REQUEST]: {
          description: "The callback path is not a path of this application.",
        },
      },
    },
  },
  "/users/{id}/resend-verification-email": {
    post: {
      tags: [tag],
      parameters: [IdParamSchema],
      summary: "Resends the verification email of a user",
      description: "Admin only.",
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: UserDtoSchema },
          },
        },
      },
    },
  },
  "/users/{id}/role": {
    patch: {
      tags: [tag],
      parameters: [IdParamSchema],
      summary: "Sets the role of a user",
      description: "Admin only.",
      requestBody: {
        required: true,
        content: {
          [ContentType.JSON]: { schema: SetUserRoleDtoSchema },
        },
      },
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: UserDtoSchema },
          },
        },
      },
    },
  },
  "/users/me/invitations": {
    get: {
      tags: [tag],
      parameters: [InvitationStatusQueryParamSchema],
      summary: "Returns invitations for the current user",
      responses: {
        [HTTPCode.OK]: {
          content: {
            [ContentType.JSON]: { schema: InvitationResponseSchema.array() },
          },
        },
      },
    },
  },
};
