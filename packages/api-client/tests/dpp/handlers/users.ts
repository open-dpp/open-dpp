import { randomUUID } from "node:crypto";
import { http, HttpResponse } from "msw";
import { baseURL } from "./index";
import { invitationsPlainFactory } from "@open-dpp/testing";
import { checkQueryParameters } from "../../utils";
import {
  InvitationStatusDto,
  Language,
  type MeDto,
  RequestEmailChangeDtoSchema,
  ResendVerificationEmailDtoSchema,
  TourProgressDtoSchema,
  type TourStateDto,
  UpdateProfileDtoSchema,
} from "@open-dpp/dto";

export const userInvitation = invitationsPlainFactory.build();

export const meResponse: MeDto = {
  user: {
    id: randomUUID(),
    email: "user@example.com",
    firstName: "Test",
    lastName: "User",
    name: "Test User",
    image: null,
    emailVerified: true,
    preferredLanguage: Language.en,
    createdAt: new Date("2026-05-02T10:00:00Z"),
    updatedAt: new Date("2026-05-02T10:00:00Z"),
  },
  pendingEmailChange: null,
};

export const mePendingResponse: MeDto = {
  ...meResponse,
  pendingEmailChange: {
    newEmail: "new@example.com",
    requestedAt: new Date("2026-05-02T11:00:00Z"),
  },
};

export const finishedTour: TourStateDto = { tour: "first-passport", status: "done", version: 1 };

function validationError(details: unknown) {
  return HttpResponse.json({ message: "Validation failed", details }, { status: 422 });
}

export const userHandlers = [
  http.get(`${baseURL}/users/me/invitations`, async ({ request }) => {
    const errorResponse = checkQueryParameters(request, {
      status: InvitationStatusDto.PENDING,
    });
    return HttpResponse.json(errorResponse || [userInvitation], { status: 200 });
  }),
  http.get(`${baseURL}/users/me/tours`, async () => {
    return HttpResponse.json([finishedTour], { status: 200 });
  }),
  http.put(`${baseURL}/users/me/tours/first-passport`, async ({ request }) => {
    const result = TourProgressDtoSchema.safeParse(await request.json());
    if (!result.success) {
      return validationError(result.error.issues);
    }
    return HttpResponse.json({ tour: "first-passport", ...result.data }, { status: 200 });
  }),
  http.get(`${baseURL}/users/me`, async () => {
    return HttpResponse.json(meResponse, { status: 200 });
  }),
  http.patch(`${baseURL}/users/me`, async ({ request }) => {
    const result = UpdateProfileDtoSchema.safeParse(await request.json());
    if (!result.success) {
      return validationError(result.error.issues);
    }
    return HttpResponse.json(
      { ...meResponse, user: { ...meResponse.user, ...result.data } },
      { status: 200 },
    );
  }),
  http.post(`${baseURL}/users/me/email-change`, async ({ request }) => {
    const result = RequestEmailChangeDtoSchema.safeParse(await request.json());
    if (!result.success) {
      return validationError(result.error.issues);
    }
    return HttpResponse.json(
      {
        ...meResponse,
        pendingEmailChange: { newEmail: result.data.newEmail, requestedAt: new Date() },
      },
      { status: 202 },
    );
  }),
  // The body is optional: callers which send none keep working
  http.post(`${baseURL}/users/me/resend-verification-email`, async ({ request }) => {
    const text = await request.text();
    const result = ResendVerificationEmailDtoSchema.optional().safeParse(
      text.length > 0 ? JSON.parse(text) : undefined,
    );
    if (!result.success) {
      return validationError(result.error.issues);
    }
    return HttpResponse.json(meResponse.user, { status: 200 });
  }),
  http.delete(`${baseURL}/users/me/email-change`, async () => {
    return HttpResponse.json(meResponse, { status: 200 });
  }),
  http.post(`${baseURL}/users/email-change/revoke`, async ({ request }) => {
    const body = (await request.json()) as { token?: unknown };
    if (typeof body?.token !== "string" || body.token.length === 0) {
      return HttpResponse.json({ status: "invalid" }, { status: 200 });
    }
    return HttpResponse.json({ status: "ok" }, { status: 200 });
  }),
  http.get(`${baseURL}/users/email-change/revoke/info`, async ({ request }) => {
    const token = new URL(request.url).searchParams.get("token");
    if (!token) {
      return HttpResponse.json({ valid: false }, { status: 200 });
    }
    return HttpResponse.json({ valid: true, newEmail: "new@example.com" }, { status: 200 });
  }),
];
