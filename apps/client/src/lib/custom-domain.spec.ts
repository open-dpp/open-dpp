import {
  type CustomDomainDto,
  CustomDomainStatus,
  type CustomDomainStatusType,
} from "@open-dpp/dto";
import { AxiosError, type AxiosResponse } from "axios";
import { describe, expect, it } from "vitest";
import { customDomainFailureOf, customDomainStepsOf } from "./custom-domain.ts";

function domain(status: CustomDomainStatusType): CustomDomainDto {
  return { hostname: "passports.example.com", status, publishedLinkCount: 0 };
}

function statesOf(...args: Parameters<typeof customDomainStepsOf>) {
  return Object.fromEntries(customDomainStepsOf(...args).map(({ key, state }) => [key, state]));
}

describe("customDomainStepsOf", () => {
  it.each([
    [CustomDomainStatus.PENDING_DNS, { dns: "open", https: "open", active: "open" }],
    [CustomDomainStatus.PENDING_HTTPS, { dns: "done", https: "open", active: "open" }],
    [CustomDomainStatus.ACTIVE, { dns: "done", https: "done", active: "done" }],
  ])("reads the steps from the status %s before any check", (status, expected) => {
    expect(statesOf(domain(status), null)).toEqual(expected);
  });

  it("tells that an active domain does not work right now", () => {
    expect(
      statesOf(domain(CustomDomainStatus.ACTIVE), {
        dnsPassed: false,
        dnsRecords: [],
        httpsPassed: false,
      }),
    ).toEqual({ dns: "problem", https: "problem", active: "done" });
  });

  it("does not call it a problem while the domain is being set up", () => {
    expect(
      statesOf(domain(CustomDomainStatus.PENDING_HTTPS), {
        dnsPassed: true,
        dnsRecords: ["cloud.example.com"],
        httpsPassed: false,
      }),
    ).toEqual({ dns: "done", https: "open", active: "open" });
  });
});

describe("customDomainFailureOf", () => {
  function apiError(status: number) {
    return new AxiosError("", "", undefined, undefined, { status } as AxiosResponse);
  }

  it.each([
    [400, "invalid"],
    [409, "taken"],
    [403, "failed"],
    [500, "failed"],
  ])("reads the status %i as %s", (status, failure) => {
    expect(customDomainFailureOf(apiError(status))).toBe(failure);
  });

  it("reads any other error as failed", () => {
    expect(customDomainFailureOf(new Error("offline"))).toBe("failed");
  });
});
