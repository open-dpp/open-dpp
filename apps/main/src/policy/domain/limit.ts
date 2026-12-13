import { PolicyKey } from "@open-dpp/dto";
import { ValueError } from "@open-dpp/exception";
import { LimitExceededError } from "./limit-exceeded.error";
import { Policy, PolicyCreateProps } from "./policy";
import { getLimitRule } from "./policy-rules";

export type LimitCreateProps = PolicyCreateProps & {
  /** The Usage at the time the limit is created, taken from a Recount. */
  count: number;
};

export type LimitCreateDbProps = PolicyCreateProps & {
  /** Missing on a document that was stored before the Usage was, or by an older release. */
  count?: number;
};

/**
 * A cap on how much of something an Organization may hold at once, together with the Usage: how
 * much of it the Organization holds right now. The Usage is stored in counted units (passports,
 * Members, bytes of media) and changes with every write through the methods below.
 */
export class Limit extends Policy {
  private readonly count: number | undefined;

  protected constructor(
    key: PolicyKey,
    limit: number,
    organizationId: string,
    count: number | undefined,
  ) {
    super(key, limit, organizationId);
    if (count !== undefined) {
      Limit.assertWholeAmount(count, "Usage");
    }
    this.count = count;
  }

  static create(props: LimitCreateProps) {
    return new Limit(props.key, props.limit, props.organizationId, props.count);
  }

  static loadFromDb(props: LimitCreateDbProps) {
    return new Limit(props.key, props.limit, props.organizationId, props.count);
  }

  private static assertWholeAmount(amount: number, name: string): void {
    if (!Number.isInteger(amount) || amount < 0) {
      throw new ValueError(`${name} must be a non-negative integer, got ${amount}`);
    }
  }

  withLimit(limit: number): Limit {
    Limit.assertValidLimit(limit);

    return new Limit(this.getKey(), limit, this.getOrganizationId(), this.count);
  }

  /** True while no Usage is stored. Nothing can be read or changed before a Recount. */
  needsRecount(): boolean {
    return this.count === undefined;
  }

  /** The Usage in counted units: passports, Members or bytes of media. */
  getCount(): number {
    if (this.count === undefined) {
      throw new ValueError(
        `The usage of ${this.getKey()} for organization ${this.getOrganizationId()} is not counted yet`,
      );
    }
    return this.count;
  }

  /** The Usage in the unit of the limit, so in MB for media storage. */
  getUsed(): number {
    return this.getCount() / getLimitRule(this.getKey()).countPerLimitUnit;
  }

  /** A limit of 0 means unlimited, so it is never reached. */
  isReached(): boolean {
    return this.getLimit() !== 0 && this.getUsed() >= this.getLimit();
  }

  /**
   * Refuses once the cap is reached. It looks at the Usage before the change, so the one write
   * that pushes the Usage over the cap is still accepted.
   */
  assertNotReached(): void {
    if (this.isReached()) {
      throw new LimitExceededError({
        key: this.getKey(),
        limit: this.getLimit(),
        used: this.getUsed(),
      });
    }
  }

  withUsageRaisedBy(amount: number): Limit {
    Limit.assertWholeAmount(amount, "Amount");
    this.assertNotReached();

    return this.withCount(this.getCount() + amount);
  }

  /** Never refuses and stops at 0. */
  withUsageLoweredBy(amount: number): Limit {
    Limit.assertWholeAmount(amount, "Amount");

    return this.withCount(Math.max(0, this.getCount() - amount));
  }

  /** Takes the Usage a Recount found in the source data. */
  withRecountedUsage(count: number): Limit {
    return this.withCount(count);
  }

  private withCount(count: number): Limit {
    return new Limit(this.getKey(), this.getLimit(), this.getOrganizationId(), count);
  }
}
