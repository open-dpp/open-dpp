import type { PolicyKey } from "@open-dpp/dto";
import { Policy, PolicyCreateProps } from "./policy";

export type QuotaPeriod = "year" | "month" | "day";

export type QuotaCreateProps = PolicyCreateProps & {
  period: QuotaPeriod;
};

export type QuotaCreateDbProps = QuotaCreateProps & {
  count: number;
  lastSetBack: Date;
};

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
    return new Quota(props.key, props.limit, props.organizationId, 0, props.period, new Date());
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
    const sameYear = now.getFullYear() === this.lastSetBack.getFullYear();
    const sameMonth = now.getMonth() === this.lastSetBack.getMonth();
    const sameDay = sameYear && sameMonth && now.getDate() === this.lastSetBack.getDate();

    switch (this.period) {
      case "day":
        return !sameDay;
      case "month":
        return !sameYear || !sameMonth;
      case "year":
        return !sameYear;
      default:
        return false;
    }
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
    return new Quota(
      this.getKey(),
      this.getLimit(),
      this.getOrganizationId(),
      this.count + amount,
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

  getNextReset(): Date {
    const nextReset = new Date(this.lastSetBack);
    nextReset.setHours(0, 0, 0, 0);

    switch (this.period) {
      case "day":
        nextReset.setDate(nextReset.getDate() + 1);
        break;
      case "month":
        nextReset.setDate(1);
        nextReset.setMonth(nextReset.getMonth() + 1);
        break;
      case "year":
        nextReset.setMonth(0, 1);
        nextReset.setFullYear(nextReset.getFullYear() + 1);
        break;
    }

    return nextReset;
  }
}
