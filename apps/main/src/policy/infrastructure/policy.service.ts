import { Injectable, Logger } from "@nestjs/common";
import { type PolicyKey } from "@open-dpp/dto";
import { EnvService } from "@open-dpp/env";
import { DbSessionOptions } from "../../database/query-options";
import { TransactionService } from "../../database/transaction.service";
import { DateTime } from "../../lib/date-time";
import { Limit } from "../domain/limit";
import type { RenewalDetails } from "../domain/limit-exceeded.error";
import {
  getCountedRule,
  getLimitRule,
  getQuotaRule,
  isCountedFromSource,
  PolicyDefinitions,
} from "../domain/policy-rules";
import { Quota } from "../domain/quota";
import { LimitRepository } from "./limit.repository";
import { QuotaRepository } from "./quota.repository";
import { UsageSourceRegistry } from "./usage-source.registry";

interface PolicyRuleUtilization extends LimitAndValue {
  key: PolicyKey;
}

export interface LimitAndValue extends RenewalDetails {
  limit: number;
  used: number;
}

export interface RecountResult {
  /** The policy with the recounted Usage, as it is stored now. */
  policy: Limit | Quota;
  /** The Usage that was stored before for the same period, or undefined if none was. */
  previousCount: number | undefined;
}

/**
 * Reads and changes the Usage of an Organization. The Usage is stored on the policy document, so
 * answering a request counts nothing: only a document that is missing or has no Usage yet is
 * recounted from the source data.
 */
@Injectable()
export class PolicyService {
  private readonly logger = new Logger(PolicyService.name);

  constructor(
    private readonly limitRepository: LimitRepository,
    private readonly quotaRepository: QuotaRepository,
    private readonly envService: EnvService,
    private readonly usageSources: UsageSourceRegistry,
    private readonly transactionService: TransactionService,
  ) {}

  async isLimitReached(orgaId: string, key: PolicyKey): Promise<LimitAndValue> {
    return utilizationOf(await this.getOrCreateLimit(orgaId, key));
  }

  /**
   * The limit with its stored Usage. A document that is missing is created from a Recount, and
   * one that has no Usage yet gets it from a Recount. Both are stored first, in a transaction,
   * so that a write that runs at the same time is not lost.
   */
  async getOrCreateLimit(organizationId: string, key: PolicyKey): Promise<Limit> {
    getLimitRule(key);

    const stored = await this.limitRepository.findOneByOrganizationIdAndKey(organizationId, key);
    if (stored && !stored.needsRecount()) {
      return stored;
    }

    return await this.transactionService.withTransaction(async (options) =>
      this.limitRepository.update(
        await this.loadCountedLimit(organizationId, key, options),
        options,
      ),
    );
  }

  /**
   * Raises the Usage in the transaction of the caller, before the caller writes its record. It
   * refuses with a `LimitExceededError` once the limit is reached, which is the check that
   * decides: when two transactions change the same Usage, MongoDB aborts one of them, and it is
   * run again against the Usage the other one stored.
   *
   * `createdAt` is the creation date of the record. A Quota requires it, because it counts only
   * the records of its own period; a Limit ignores it.
   */
  async raiseUsage(
    organizationId: string,
    key: PolicyKey,
    amount: number,
    options: DbSessionOptions,
    createdAt?: Date,
  ): Promise<void> {
    const policy = await this.loadCountedPolicy(organizationId, key, options);
    await this.store(policy.withUsageRaisedBy(amount, createdAt), options);
  }

  /**
   * Lowers the Usage in the transaction of the caller, before the caller removes its record. A
   * Quota requires the creation date of the record: one of an earlier period gives nothing back.
   */
  async lowerUsage(
    organizationId: string,
    key: PolicyKey,
    amount: number,
    options: DbSessionOptions,
    createdAt?: Date,
  ): Promise<void> {
    const policy = await this.loadCountedPolicy(organizationId, key, options);
    if (policy.wouldDropBelowZero(amount, createdAt)) {
      this.logger.warn(
        `The usage of ${key} for organization ${organizationId} has drifted: lowering ${policy.getCount()} by ${amount} stops at 0`,
      );
    }
    await this.store(policy.withUsageLoweredBy(amount, createdAt), options);
  }

  /**
   * Recomputes the Usage of a policy from the source data and stores it. For a Quota that is the
   * Usage of the current period. It runs in the transaction of the caller, where it sees the
   * caller's own writes, or in its own.
   */
  async recount(
    organizationId: string,
    key: PolicyKey,
    options?: DbSessionOptions,
  ): Promise<RecountResult> {
    const rule = getCountedRule(key);

    if (!options) {
      return await this.transactionService.withTransaction((ownOptions) =>
        this.recount(organizationId, key, ownOptions),
      );
    }

    if (rule.type === "quota") {
      const stored = (
        await this.quotaRepository.findOneByOrganizationIdAndKey(organizationId, key, options)
      )?.withResetIfDue(DateTime.now());
      const recounted = await this.recountedQuota(
        stored ?? (await this.createCountedQuota(organizationId, key, options)),
        options,
      );
      return {
        policy: await this.quotaRepository.update(recounted, options),
        previousCount: stored?.getCount(),
      };
    }

    const stored = await this.limitRepository.findOneByOrganizationIdAndKey(
      organizationId,
      key,
      options,
    );
    const recounted = await this.recountedLimit(stored, organizationId, key, options);

    return {
      policy: await this.limitRepository.update(recounted, options),
      previousCount: stored && !stored.needsRecount() ? stored.getCount() : undefined,
    };
  }

  /** The stored limit, or a new one with the default cap, with the Usage of the source data. */
  private async recountedLimit(
    stored: Limit | undefined,
    organizationId: string,
    key: PolicyKey,
    options: DbSessionOptions,
  ): Promise<Limit> {
    const count = await this.usageSources.count(organizationId, key, options);
    return stored
      ? stored.withRecountedUsage(count)
      : this.createDefaultLimit(organizationId, key, count);
  }

  /** The quota with the Usage that the source data holds for its period. */
  private async recountedQuota(quota: Quota, options: DbSessionOptions): Promise<Quota> {
    const count = await this.usageSources.count(quota.getOrganizationId(), quota.getKey(), {
      ...options,
      createdSince: quota.getPeriodStart(),
    });
    return quota.withRecountedUsage(count);
  }

  /** The policy as the transaction sees it, with its current Usage, for a change to that Usage. */
  private async loadCountedPolicy(
    organizationId: string,
    key: PolicyKey,
    options: DbSessionOptions,
  ): Promise<Limit | Quota> {
    return getCountedRule(key).type === "quota"
      ? await this.loadCurrentQuota(organizationId, key, options)
      : await this.loadCountedLimit(organizationId, key, options);
  }

  private async store(policy: Limit | Quota, options: DbSessionOptions): Promise<void> {
    if (policy instanceof Quota) {
      await this.quotaRepository.update(policy, options);
    } else {
      await this.limitRepository.update(policy, options);
    }
  }

  /**
   * The limit as the transaction sees it, with a Usage. A document that is missing or has no
   * Usage gets it from a Recount, which the caller stores together with its change.
   */
  private async loadCountedLimit(
    organizationId: string,
    key: PolicyKey,
    options: DbSessionOptions,
  ): Promise<Limit> {
    getLimitRule(key);

    const stored = await this.limitRepository.findOneByOrganizationIdAndKey(
      organizationId,
      key,
      options,
    );
    if (stored && !stored.needsRecount()) {
      return stored;
    }

    return await this.recountedLimit(stored, organizationId, key, options);
  }

  /**
   * The quota as the transaction sees it, started over if its period has elapsed. A missing one
   * is created from the default, with the Usage of a Recount if its records can be counted. The
   * caller stores it together with its change.
   */
  private async loadCurrentQuota(
    organizationId: string,
    key: PolicyKey,
    options: DbSessionOptions,
  ): Promise<Quota> {
    const rule = getQuotaRule(key);

    const stored = await this.quotaRepository.findOneByOrganizationIdAndKey(
      organizationId,
      key,
      options,
    );
    if (stored) {
      return stored.withResetIfDue(DateTime.now());
    }

    return isCountedFromSource(rule)
      ? await this.recountedQuota(
          await this.createCountedQuota(organizationId, key, options),
          options,
        )
      : this.createDefaultQuota(organizationId, key);
  }

  /**
   * A new quota for a key whose records are counted, not recounted yet. The previous release
   * stored the cap of such a key as a limit. If that document exists, its cap applies instead of
   * the default: a bulk import that resumes at startup can need the quota before the migration
   * `20261229090000-yearly-passport-quota` has moved the cap.
   */
  private async createCountedQuota(
    organizationId: string,
    key: PolicyKey,
    options: DbSessionOptions,
  ): Promise<Quota> {
    const quota = this.createDefaultQuota(organizationId, key);
    const formerLimit = await this.limitRepository.findOneByOrganizationIdAndKey(
      organizationId,
      key,
      options,
    );
    return formerLimit ? quota.withLimit(formerLimit.getLimit()) : quota;
  }

  /**
   * The quota, started over if its period has elapsed. The reset runs in a transaction, so it
   * cannot overwrite Usage that is recorded at the same time.
   */
  async getQuota(organizationId: string, key: PolicyKey): Promise<Quota | undefined> {
    getQuotaRule(key);

    const quota = await this.quotaRepository.findOneByOrganizationIdAndKey(organizationId, key);
    if (!quota?.needsReset(DateTime.now())) {
      return quota;
    }

    return await this.transactionService.withTransaction(async (options) => {
      const current = await this.quotaRepository.findOneByOrganizationIdAndKey(
        organizationId,
        key,
        options,
      );
      const now = DateTime.now();
      if (!current?.needsReset(now)) {
        return current;
      }
      return await this.quotaRepository.update(current.withReset(now), options);
    });
  }

  /**
   * The quota of the Organization, created from the default if it has none. It is created in a
   * transaction, so that two requests that need it at the same time end up with the same one.
   */
  async getOrCreateQuota(organizationId: string, key: PolicyKey): Promise<Quota> {
    const quota = await this.getQuota(organizationId, key);
    if (quota) {
      return quota;
    }

    return await this.transactionService.withTransaction(
      async (options) =>
        (await this.quotaRepository.findOneByOrganizationIdAndKey(organizationId, key, options)) ??
        (await this.quotaRepository.update(
          await this.loadCurrentQuota(organizationId, key, options),
          options,
        )),
    );
  }

  async isQuotaExceeded(orgaId: string, key: PolicyKey): Promise<LimitAndValue> {
    return utilizationOf(await this.getOrCreateQuota(orgaId, key));
  }

  /** `count` is the Usage at this moment, taken from a Recount. */
  createDefaultLimit(organizationId: string, key: PolicyKey, count: number): Limit {
    return Limit.create({
      key: getLimitRule(key).key,
      organizationId,
      limit: this.getDefaultLimit(key),
      count,
    });
  }

  createDefaultQuota(organizationId: string, key: PolicyKey): Quota {
    return Quota.create({
      key,
      organizationId,
      limit: this.getDefaultLimit(key),
      period: getQuotaRule(key).period,
    });
  }

  private getDefaultLimit(key: PolicyKey): number {
    const rule = PolicyDefinitions[key];

    return this.envService.get(rule.defaultlimit);
  }

  async enforce(organizationId: string, keys: PolicyKey[]): Promise<PolicyRuleUtilization | null> {
    let result: PolicyRuleUtilization | null = null;

    for (const key of keys) {
      const policy =
        PolicyDefinitions[key].type === "limit"
          ? await this.getOrCreateLimit(organizationId, key)
          : await this.getOrCreateQuota(organizationId, key);

      if (policy.isReached()) {
        result = {
          key,
          ...utilizationOf(policy),
        };
      }
    }

    return result;
  }

  /**
   * Records Usage of a quota that is already spent, so it never refuses. It runs in its own
   * transaction: of several increments at the same time none is lost, and none is overwritten by
   * the reset of a period.
   */
  async incrementQuota(organizationId: string, key: PolicyKey, amount: number = 1): Promise<Quota> {
    getQuotaRule(key);

    return await this.transactionService.withTransaction(async (options) => {
      const quota = await this.loadCurrentQuota(organizationId, key, options);
      return await this.quotaRepository.update(quota.withIncrement(amount), options);
    });
  }
}

/** What the API tells about a policy: its cap, the Usage and, for a quota, the next reset. */
function utilizationOf(policy: Limit | Quota): LimitAndValue {
  return {
    limit: policy.getLimit(),
    used: policy.getUsed(),
    ...policy.getRenewalDetails(),
  };
}
