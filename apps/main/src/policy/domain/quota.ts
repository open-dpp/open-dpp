import type { PolicyKey } from "@open-dpp/dto";
import { ValueError } from "@open-dpp/exception";
import { DateTime } from "../../lib/date-time";
import { Policy, PolicyCreateProps } from "./policy";
import { type QuotaPeriod, startOfNextPeriod, startOfPeriod } from "./quota-period";

export type QuotaCreateProps = PolicyCreateProps & {
  period: QuotaPeriod;
};

export type QuotaCreateDbProps = QuotaCreateProps & {
  count: number;
  lastSetBack: Date;
};

/**
 * A cap on how much an Organization may consume within a period, together with the Usage of the
 * period that `lastSetBack` lies in. AI tokens are recorded after they are spent. Passports are
 * counted while they are created, and one that is deleted in the period it was created in gives
 * its place back.
 */
export class Quota extends Policy {
  private readonly period: QuotaPeriod;
  private readonly count: number;
  private readonly lastSetBack: Date;

  protected constructor(
    key: PolicyKey,
    limit: number,
    organizationId: string,
    count: number,
    period: QuotaPeriod,
    lastSetBack: Date,
  ) {
    super(key, limit, organizationId);
    this.count = count;
    this.period = period;
    this.lastSetBack = lastSetBack;
  }

  static create(props: QuotaCreateProps) {
    return new Quota(props.key, props.limit, props.organizationId, 0, props.period, DateTime.now());
  }

  static loadFromDb(props: QuotaCreateDbProps) {
    return new Quota(
      props.key,
      props.limit,
      props.organizationId,
      props.count,
      props.period,
      props.lastSetBack,
    );
  }

  withLimit(limit: number): Quota {
    Quota.assertValidLimit(limit);

    return new Quota(
      this.getKey(),
      limit,
      this.getOrganizationId(),
      this.count,
      this.period,
      this.lastSetBack,
    );
  }

  needsReset(now: Date): boolean {
    return !this.isInPeriod(now);
  }

  /** The first moment of the period whose Usage is counted. */
  getPeriodStart(): Date {
    return startOfPeriod(this.period, this.lastSetBack);
  }

  private isInPeriod(at: Date): boolean {
    return startOfPeriod(this.period, at).getTime() === this.getPeriodStart().getTime();
  }

  getUsed(): number {
    return this.count;
  }

  /** The quota as it is, or started over if its period has elapsed at `now`. */
  withResetIfDue(now: Date): Quota {
    return this.needsReset(now) ? this.withReset(now) : this;
  }

  /** Starts the Usage over for the period that `now` lies in. */
  withReset(now: Date): Quota {
    return new Quota(this.getKey(), this.getLimit(), this.getOrganizationId(), 0, this.period, now);
  }

  getPeriod() {
    return this.period;
  }

  /** Records Usage that is already spent, so it never refuses, not even beyond the cap. */
  withIncrement(amount: number = 1): Quota {
    return this.withCount(this.count + amount);
  }

  /** Whether a record counts for the period. Guessing its date could free a place for nothing. */
  private countsRecordOf(createdAt: Date | undefined): boolean {
    if (!createdAt) {
      throw new ValueError(
        `The usage of ${this.getKey()} needs the creation date of the record it counts`,
      );
    }
    return this.isInPeriod(createdAt);
  }

  /**
   * Counts `amount` new records, or refuses once the cap is reached. Records that were created
   * outside the period do not count, so the Usage stays what a Recount finds.
   */
  withUsageRaisedBy(amount: number, createdAt?: Date): Quota {
    Quota.assertWholeAmount(amount, "Amount");
    this.assertNotReached();

    return this.countsRecordOf(createdAt) ? this.withCount(this.count + amount) : this;
  }

  /**
   * True when giving `amount` back would leave less than nothing. More goes than was counted, so
   * the Usage has drifted from the source data.
   */
  wouldDropBelowZero(amount: number, createdAt?: Date): boolean {
    return this.countsRecordOf(createdAt) && amount > this.count;
  }

  /**
   * Gives the places of `amount` removed records back. Records from another period were counted
   * there, so removing them changes nothing. Never refuses and stops at 0.
   */
  withUsageLoweredBy(amount: number, createdAt?: Date): Quota {
    Quota.assertWholeAmount(amount, "Amount");

    return this.countsRecordOf(createdAt) ? this.withCount(Math.max(0, this.count - amount)) : this;
  }

  /** Takes the Usage a Recount found in the source data for the period of this quota. */
  withRecountedUsage(count: number): Quota {
    Quota.assertWholeAmount(count, "Usage");

    return this.withCount(count);
  }

  private withCount(count: number): Quota {
    return new Quota(
      this.getKey(),
      this.getLimit(),
      this.getOrganizationId(),
      count,
      this.period,
      this.lastSetBack,
    );
  }

  getCount() {
    return this.count;
  }

  getLastReset() {
    return this.lastSetBack;
  }

  override getNextReset(): Date {
    return startOfNextPeriod(this.period, this.lastSetBack);
  }
}
