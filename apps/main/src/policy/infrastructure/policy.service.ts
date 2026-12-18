import { Injectable, Logger } from "@nestjs/common";
import { type PolicyKey } from "@open-dpp/dto";
import { EnvService } from "@open-dpp/env";
import { DbSessionOptions } from "../../database/query-options";
import { TransactionService } from "../../database/transaction.service";
import { Limit } from "../domain/limit";
import { getLimitRule, getQuotaRule, PolicyDefinitions } from "../domain/policy-rules";
import { Quota } from "../domain/quota";
import { LimitRepository } from "./limit.repository";
import { QuotaRepository } from "./quota.repository";
import { UsageSourceRegistry } from "./usage-source.registry";

interface PolicyRuleUtilization {
  key: string;
  used: number;
  limit: number;
  reset?: Date;
}

export interface LimitAndValue {
  limit: number;
  used: number;
  reset?: Date;
}

export interface RecountResult {
  /** The limit with the recounted Usage, as it is stored now. */
  limit: Limit;
  /** The Usage that was stored before, or undefined if none was. */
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
   */
  async raiseUsage(
    organizationId: string,
    key: PolicyKey,
    amount: number,
    options: DbSessionOptions,
  ): Promise<void> {
    const limit = await this.loadCountedLimit(organizationId, key, options);
    await this.limitRepository.update(limit.withUsageRaisedBy(amount), options);
  }

  /** Lowers the Usage in the transaction of the caller, before the caller removes its record. */
  async lowerUsage(
    organizationId: string,
    key: PolicyKey,
    amount: number,
    options: DbSessionOptions,
  ): Promise<void> {
    const limit = await this.loadCountedLimit(organizationId, key, options);
    if (limit.wouldDropBelowZero(amount)) {
      this.logger.warn(
        `The usage of ${key} for organization ${organizationId} has drifted: lowering ${limit.getCount()} by ${amount} stops at 0`,
      );
    }
    await this.limitRepository.update(limit.withUsageLoweredBy(amount), options);
  }

  /**
   * Recomputes the Usage of a limit from the source data and stores it. It runs in the
   * transaction of the caller, where it sees the caller's own writes, or in its own.
   */
  async recount(
    organizationId: string,
    key: PolicyKey,
    options?: DbSessionOptions,
  ): Promise<RecountResult> {
    getLimitRule(key);

    if (!options) {
      return await this.transactionService.withTransaction((ownOptions) =>
        this.recount(organizationId, key, ownOptions),
      );
    }

    const stored = await this.limitRepository.findOneByOrganizationIdAndKey(
      organizationId,
      key,
      options,
    );
    const recounted = await this.recounted(stored, organizationId, key, options);

    return {
      limit: await this.limitRepository.update(recounted, options),
      previousCount: stored && !stored.needsRecount() ? stored.getCount() : undefined,
    };
  }

  /** The stored limit, or a new one with the default cap, with the Usage of the source data. */
  private async recounted(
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

    return await this.recounted(stored, organizationId, key, options);
  }

  /**
   * The quota, started over if its period has elapsed. The reset runs in a transaction, so it
   * cannot overwrite tokens that are recorded at the same time.
   */
  async getQuota(organizationId: string, key: PolicyKey): Promise<Quota | undefined> {
    getQuotaRule(key);

    const quota = await this.quotaRepository.findOneByOrganizationIdAndKey(organizationId, key);
    if (!quota?.needsReset(new Date())) {
      return quota;
    }

    return await this.transactionService.withTransaction(async (options) => {
      const current = await this.quotaRepository.findOneByOrganizationIdAndKey(
        organizationId,
        key,
        options,
      );
      const now = new Date();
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
        (await this.quotaRepository.update(this.createDefaultQuota(organizationId, key), options)),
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
      const stored =
        (await this.quotaRepository.findOneByOrganizationIdAndKey(organizationId, key, options)) ??
        this.createDefaultQuota(organizationId, key);
      return await this.quotaRepository.update(
        stored.withResetIfDue(new Date()).withIncrement(amount),
        options,
      );
    });
  }
}

/** What the API tells about a policy: its cap, the Usage and, for a quota, the next reset. */
function utilizationOf(policy: Limit | Quota): LimitAndValue {
  return {
    limit: policy.getLimit(),
    used: policy.getUsed(),
    ...(policy instanceof Quota ? { reset: policy.getNextReset() } : {}),
  };
}
