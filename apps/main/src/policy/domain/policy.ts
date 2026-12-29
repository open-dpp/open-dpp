import type { PolicyKey } from "@open-dpp/dto";
import { ValueError } from "@open-dpp/exception";
import { LimitExceededError, type RenewalDetails } from "./limit-exceeded.error";
import { calendarDateOf } from "./quota-period";

export interface PolicyCreateProps {
  organizationId: string;
  key: PolicyKey;
  limit: number;
}

/**
 * A policy rule applied to a single organization: the cap on `key` that this
 * organization is held to. `Limit` caps what is held at once, `Quota` what is
 * consumed within a period, so its counter resets.
 */
export abstract class Policy {
  private readonly key: PolicyKey;
  private readonly organizationId: string;
  private readonly limit: number;

  protected constructor(key: PolicyKey, limit: number, organizationId: string) {
    Policy.assertValidLimit(limit);
    this.key = key;
    this.limit = limit;
    this.organizationId = organizationId;
  }

  protected static assertValidLimit(limit: number): void {
    if (!Number.isInteger(limit) || limit < 0) {
      throw new ValueError(`Limit must be a non-negative integer, got ${limit}`);
    }
  }

  protected static assertWholeAmount(amount: number, name: string): void {
    if (!Number.isInteger(amount) || amount < 0) {
      throw new ValueError(`${name} must be a non-negative integer, got ${amount}`);
    }
  }

  getKey() {
    return this.key;
  }

  getOrganizationId() {
    return this.organizationId;
  }

  getLimit(): number {
    return this.limit;
  }

  /** The Usage in the unit of the limit. */
  abstract getUsed(): number;

  /** A limit of 0 means unlimited, so it is never reached. */
  isReached(): boolean {
    return this.limit !== 0 && this.getUsed() >= this.limit;
  }

  /** When the Usage starts over. A Limit never does. */
  getNextReset(): Date | undefined {
    return undefined;
  }

  /** When the Usage starts over, for an answer of the API. */
  getRenewalDetails(): RenewalDetails {
    const reset = this.getNextReset();
    return reset ? { reset, resetDate: calendarDateOf(reset) } : {};
  }

  /**
   * Refuses once the cap is reached. It looks at the Usage before the change, so the one write
   * that pushes the Usage over the cap is still accepted.
   */
  assertNotReached(): void {
    if (this.isReached()) {
      throw new LimitExceededError({
        key: this.key,
        limit: this.limit,
        used: this.getUsed(),
        ...this.getRenewalDetails(),
      });
    }
  }
}
