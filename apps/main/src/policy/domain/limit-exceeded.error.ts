import type { PolicyKey } from "@open-dpp/dto";

/** When a Quota starts over. Empty for a Limit, which never does. */
export interface RenewalDetails {
  reset?: Date;
  /**
   * The same moment as a date on the calendar of the server (`YYYY-MM-DD`), to be shown to a
   * User. Elsewhere in the world `reset` can still lie on the day before.
   */
  resetDate?: string;
}

export interface LimitExceededDetails extends RenewalDetails {
  key: PolicyKey;
  limit: number;
  /** In the unit of the limit, so in MB for media storage. */
  used: number;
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
