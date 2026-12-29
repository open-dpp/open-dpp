import type { PolicyKey } from "@open-dpp/dto";

export interface LimitExceededDetails {
  key: PolicyKey;
  limit: number;
  /** In the unit of the limit, so in MB for media storage. */
  used: number;
  /** When a Quota starts over. Missing for a Limit, which never does. */
  reset?: Date;
}

/**
 * The Usage of an Organization has reached its limit, so nothing more is accepted. Answered with
 * 429 and the details.
 *
 * It lives here and not in `@open-dpp/exception`: none of the errors there is answered with 429,
 * and the answer carries the details of a limit, which only this module knows.
 */
export class LimitExceededError extends Error {
  constructor(readonly details: LimitExceededDetails) {
    super(`Limit exceeded: ${details.used}/${details.limit} of ${details.key} used`);
  }
}
