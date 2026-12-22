import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";
import { isBadRequestError, passwordConfirmedChangeFailureOf, statusOf } from "./api-error-mapping";

function apiError(status: number): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError(`Request failed with status code ${status}`, undefined, config, null, {
    status,
    statusText: "",
    data: {},
    headers: {},
    config,
  });
}

describe("statusOf", () => {
  it("is the status the API answered", () => {
    expect(statusOf(apiError(409))).toBe(409);
  });

  it("is undefined when the request got no answer, or the error is no API error", () => {
    expect(statusOf(new AxiosError("Network Error"))).toBeUndefined();
    expect(statusOf(new TypeError("x is not a function"))).toBeUndefined();
  });
});

describe("isBadRequestError", () => {
  it("is true for a response with status 400", () => {
    expect(isBadRequestError(apiError(400))).toBe(true);
  });

  it.each([401, 413, 429, 500])("is false for a response with status %i", (status) => {
    expect(isBadRequestError(apiError(status))).toBe(false);
  });

  it("is false when the request got no response", () => {
    expect(isBadRequestError(new AxiosError("Network Error"))).toBe(false);
  });

  it("is false for an error that is not an API error", () => {
    expect(isBadRequestError(new Error("boom"))).toBe(false);
    expect(isBadRequestError({ response: { status: 400 } })).toBe(false);
  });
});

describe("passwordConfirmedChangeFailureOf", () => {
  it.each([
    [400, "wrongPassword"],
    [429, "rateLimited"],
    [403, "failed"],
    [500, "failed"],
  ])("reads a response with status %i as %s", (status, failure) => {
    expect(passwordConfirmedChangeFailureOf(apiError(status))).toBe(failure);
  });

  it("reads a request without a response as failed, e.g. when the network is down", () => {
    expect(passwordConfirmedChangeFailureOf(new AxiosError("Network Error"))).toBe("failed");
  });

  it("reads an error that is not an API error as failed", () => {
    expect(passwordConfirmedChangeFailureOf(new Error("boom"))).toBe("failed");
    expect(passwordConfirmedChangeFailureOf({ response: { status: 400 } })).toBe("failed");
  });
});
