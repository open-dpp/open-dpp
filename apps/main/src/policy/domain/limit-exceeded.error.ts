export interface LimitExceededDetails {
  key: string;
  limit: number;
  /** In the unit of the limit, so in MB for media storage. */
  used: number;
  /** When the Usage starts over. Only set for a Quota. */
  reset?: Date;
}

/**
 * The Usage of an Organization has reached its cap, so nothing more is accepted. Answered with
 * 429 and the details.
 */
export class LimitExceededError extends Error {
  constructor(readonly details: LimitExceededDetails) {
    super(`Limit exceeded: ${details.used}/${details.limit} of ${details.key} used`);
  }
}
