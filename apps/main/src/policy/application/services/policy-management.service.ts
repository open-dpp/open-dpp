import { Injectable, Logger } from "@nestjs/common";
import { type PolicyKey, type SetPolicyLimitsDto } from "@open-dpp/dto";
import { TransactionService } from "../../../database/transaction.service";
import { PolicyDefinitions, RECOUNTABLE_KEYS } from "../../domain/policy-rules";
import { LimitRepository } from "../../infrastructure/limit.repository";
import { type LimitAndValue, PolicyService } from "../../infrastructure/policy.service";
import { QuotaRepository } from "../../infrastructure/quota.repository";

@Injectable()
export class PolicyManagementService {
  private readonly logger = new Logger(PolicyManagementService.name);

  constructor(
    private readonly limitRepository: LimitRepository,
    private readonly quotaRepository: QuotaRepository,
    private readonly policyService: PolicyService,
    private readonly transactionService: TransactionService,
  ) {}

  /**
   * Creates the policy documents the Organization does not have yet. A limit and the passport
   * quota are created from a Recount; a limit that exists is left as it is, also when it has no Usage yet.
   */
  async ensureDefaultPolicies(organizationId: string): Promise<void> {
    for (const rule of Object.values(PolicyDefinitions)) {
      if (rule.type === "quota") {
        const quota = await this.quotaRepository.findOneByOrganizationIdAndKey(
          organizationId,
          rule.key,
        );
        if (!quota) {
          await this.policyService.getOrCreateQuota(organizationId, rule.key);
        }
      } else {
        const limit = await this.limitRepository.findOneByOrganizationIdAndKey(
          organizationId,
          rule.key,
        );
        if (!limit) {
          await this.policyService.getOrCreateLimit(organizationId, rule.key);
        }
      }
    }
  }

  /**
   * Each limit is changed in a transaction, so the new cap is stored next to the Usage of that
   * moment and overwrites no change of the Usage that runs at the same time.
   */
  async setLimits(
    organizationId: string,
    limits: SetPolicyLimitsDto,
  ): Promise<Record<PolicyKey, LimitAndValue>> {
    for (const [key, limit] of Object.entries(limits) as [PolicyKey, number][]) {
      const rule = PolicyDefinitions[key];

      await this.transactionService.withTransaction(async (options) => {
        if (rule.type === "quota") {
          const quota = await this.quotaRepository.findOneByOrganizationIdAndKeyOrFail(
            organizationId,
            key,
            options,
          );
          await this.quotaRepository.update(quota.withLimit(limit), options);
        } else {
          const existing = await this.limitRepository.findOneByOrganizationIdAndKeyOrFail(
            organizationId,
            key,
            options,
          );
          await this.limitRepository.update(existing.withLimit(limit), options);
        }
      });
    }

    return await this.getPolicyUtilization(organizationId);
  }

  /**
   * Recounts the Usage of every limit and of the passport quota from the source data, in one
   * transaction, and logs a warning for each value that was wrong. The AI token quota has no
   * source data to recount from.
   */
  async recount(organizationId: string): Promise<Record<PolicyKey, LimitAndValue>> {
    const results = await this.transactionService.withTransaction(async (options) => {
      const recounted = [];
      for (const key of RECOUNTABLE_KEYS) {
        recounted.push(await this.policyService.recount(organizationId, key, options));
      }
      return recounted;
    });

    // after the commit: the transaction can run more than once
    for (const { policy, previousCount } of results) {
      if (previousCount !== undefined && previousCount !== policy.getCount()) {
        this.logger.warn(
          `Recount corrected the usage of ${policy.getKey()} for organization ${organizationId} from ${previousCount} to ${policy.getCount()}`,
        );
      }
    }

    return await this.getPolicyUtilization(organizationId);
  }

  async getPolicyUtilization(organizationId: string): Promise<Record<PolicyKey, LimitAndValue>> {
    const entries: [PolicyKey, LimitAndValue][] = [];

    for (const rule of Object.values(PolicyDefinitions)) {
      const utilization =
        rule.type === "quota"
          ? await this.policyService.isQuotaExceeded(organizationId, rule.key)
          : await this.policyService.isLimitReached(organizationId, rule.key);

      entries.push([rule.key, utilization]);
    }

    return Object.fromEntries(entries) as Record<PolicyKey, LimitAndValue>;
  }
}
