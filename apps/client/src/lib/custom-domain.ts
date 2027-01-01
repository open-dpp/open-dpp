import {
  type CustomDomainChecksDto,
  type CustomDomainDto,
  CustomDomainStatus,
} from "@open-dpp/dto";
import { isAxiosError } from "axios";
import { HTTPCode } from "../stores/http-codes.ts";

export type CustomDomainStepKey = "dns" | "https" | "active";

/** `problem`: it worked before, because the domain is active, but does not work right now. */
export type CustomDomainStepState = "done" | "open" | "problem";

export interface CustomDomainStep {
  key: CustomDomainStepKey;
  state: CustomDomainStepState;
}

/**
 * How far a custom domain is, from its DNS entry to being in use. What the last check found wins
 * over the status, because an active domain stays active when a check fails.
 */
export function customDomainStepsOf(
  { status }: CustomDomainDto,
  checks: CustomDomainChecksDto | null,
): CustomDomainStep[] {
  const isActive = status === CustomDomainStatus.ACTIVE;
  const dnsPassed = checks?.dnsPassed ?? status !== CustomDomainStatus.PENDING_DNS;
  const httpsPassed = checks?.httpsPassed ?? isActive;
  const failed: CustomDomainStepState = isActive ? "problem" : "open";
  return [
    { key: "dns", state: dnsPassed ? "done" : failed },
    { key: "https", state: httpsPassed ? "done" : failed },
    { key: "active", state: isActive ? "done" : "open" },
  ];
}

/**
 * Why a custom domain could not be changed. `changed`: somebody else has changed it since it was
 * loaded, which the answer of the API alone does not tell.
 */
export type CustomDomainFailure = "invalid" | "taken" | "failed" | "changed";

export function customDomainFailureOf(error: unknown): Exclude<CustomDomainFailure, "changed"> {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  if (status === HTTPCode.BAD_REQUEST) {
    return "invalid";
  }
  if (status === HTTPCode.CONFLICT) {
    return "taken";
  }
  return "failed";
}
