import { AxiosError, isAxiosError } from "axios";
import { HTTPCode } from "../stores/http-codes";

export class LimitError extends Error {
  constructor(
    public readonly key: string,
    public readonly limit: number,
    public readonly used: number,
    message: string = "Limit exceeded",
  ) {
    super(message);
    this.name = "LimitError";
  }
}

interface LimitErrorResponse {
  error: string;
  message: string;
  key: string;
  limit: number;
  used: number;
}

/** The status the API answered a failed call with; undefined when no answer came. */
export function statusOf(error: unknown): number | undefined {
  return isAxiosError(error) ? error.response?.status : undefined;
}

/** True if the API rejected the request itself (400): what was sent is unsupported or invalid. */
export function isBadRequestError(error: unknown): boolean {
  return error instanceof AxiosError && error.response?.status === HTTPCode.BAD_REQUEST;
}

/** Why the API refused a change that a User confirms with their current password. */
export type PasswordConfirmedChangeFailure = "wrongPassword" | "rateLimited" | "failed";

/**
 * Reads the failure of a change that a User confirms with their current password, such as an
 * email change or the deletion of their account. It takes every 400 for a wrong password, so the
 * caller has to rule out every other invalid input before it sends the request.
 */
export function passwordConfirmedChangeFailureOf(error: unknown): PasswordConfirmedChangeFailure {
  const status = statusOf(error);
  if (status === HTTPCode.BAD_REQUEST) {
    return "wrongPassword";
  }
  if (status === HTTPCode.TOO_MANY_REQUESTS) {
    return "rateLimited";
  }
  return "failed";
}

export function handleApiError(error: unknown): Error {
  if (error instanceof AxiosError) {
    if (error.response?.status === 429) {
      const data = error.response.data as LimitErrorResponse;
      if (data.key && typeof data.limit === "number" && typeof data.used === "number") {
        return new LimitError(data.key, data.limit, data.used, data.message);
      }
    }

    return error;
  }

  return new Error("unknown error");
}
