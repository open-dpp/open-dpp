import type { ChallengeLandingDto } from "@open-dpp/dto";

/** Where the Participant goes once their Challenge Session has started. */
export interface ChallengeLanding {
  path: () => string;
}

export function makeChallengeLanding(dto: ChallengeLandingDto): ChallengeLanding {
  return {
    path: () =>
      dto.kind === "passports"
        ? `/organizations/${encodeURIComponent(dto.organizationId)}/passports`
        : "/signin",
  };
}
