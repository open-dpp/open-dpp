import { type PolicyKey, PolicyKeyList } from "@open-dpp/dto";
import type { QuotaPeriod } from "./quota-period";
import { NumericEnvKeys } from "@open-dpp/env";
import { ValueError } from "@open-dpp/exception";

export interface PolicyLimitRule {
  type: "limit";
  key: PolicyKey;
  defaultlimit: NumericEnvKeys;
  description: string;
  /**
   * How many counted units make up one unit of the limit. The Usage is stored in counted units:
   * media storage counts bytes, while its limit is given in MB.
   */
  countPerLimitUnit: number;
}

export interface PolicyQuotaRule {
  type: "quota";
  key: PolicyKey;
  defaultlimit: NumericEnvKeys;
  period: QuotaPeriod;
  description: string;
  /**
   * True if the Usage is the number of records created in the period, so that a Recount can find
   * it again. Spent AI tokens leave no such records.
   */
  countedFromSource: boolean;
}

export type PolicyRule = PolicyLimitRule | PolicyQuotaRule;

const BYTES_PER_MEGABYTE = 1024 * 1024;

export const PolicyDefinitions: Record<PolicyKey, PolicyRule> = {
  [PolicyKeyList.AI_TOKEN_QUOTA]: {
    type: "quota",
    key: PolicyKeyList.AI_TOKEN_QUOTA,
    defaultlimit: "OPEN_DPP_DEFAULT_AI_TOKEN_QUOTA",
    period: "month",
    description: "AI tokens",
    countedFromSource: false,
  },
  [PolicyKeyList.MEDIA_STORAGE_LIMIT]: {
    type: "limit",
    key: PolicyKeyList.MEDIA_STORAGE_LIMIT,
    defaultlimit: "OPEN_DPP_DEFAULT_MEDIA_STORAGE_CAP",
    description: "Media storage in MB",
    countPerLimitUnit: BYTES_PER_MEGABYTE,
  },
  [PolicyKeyList.PASSPORT_CREATE_LIMIT]: {
    type: "quota",
    key: PolicyKeyList.PASSPORT_CREATE_LIMIT,
    defaultlimit: "OPEN_DPP_DEFAULT_MODEL_CREATE_CAP",
    period: "year",
    description: "Passports created in the calendar year",
    countedFromSource: true,
  },
  [PolicyKeyList.ORGANIZATION_MEMBER_LIMIT]: {
    type: "limit",
    key: PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
    defaultlimit: "OPEN_DPP_DEFAULT_ORGANIZATION_MEMBER_CAP",
    description: "Members in organization",
    countPerLimitUnit: 1,
  },
};

export function getLimitRule(key: PolicyKey): PolicyLimitRule {
  const rule = PolicyDefinitions[key];
  if (rule.type !== "limit") {
    throw new ValueError(`Policy ${key} is not a limit rule`);
  }
  return rule;
}

export function getQuotaRule(key: PolicyKey): PolicyQuotaRule {
  const rule = PolicyDefinitions[key];
  if (rule.type !== "quota") {
    throw new ValueError(`Policy ${key} is not a quota rule`);
  }
  return rule;
}

/** Whether the Usage follows records of another module, so that a Recount can find it again. */
export function isCountedFromSource(rule: PolicyRule): boolean {
  return rule.type === "limit" || rule.countedFromSource;
}

/** The rule of a policy whose Usage changes with the records it counts. */
export function getCountedRule(key: PolicyKey): PolicyRule {
  const rule = PolicyDefinitions[key];
  if (!isCountedFromSource(rule)) {
    throw new ValueError(`The usage of ${key} is not counted from source data`);
  }
  return rule;
}

/** The keys of all policies whose Usage can be recounted: every Limit, and the passport Quota. */
export const RECOUNTABLE_KEYS: readonly PolicyKey[] = Object.values(PolicyDefinitions)
  .filter(isCountedFromSource)
  .map((rule) => rule.key);
