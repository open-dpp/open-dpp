import { type PolicyKey, PolicyKeyList } from "@open-dpp/dto";
import type { QuotaPeriod } from "./quota";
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
  },
  [PolicyKeyList.MEDIA_STORAGE_LIMIT]: {
    type: "limit",
    key: PolicyKeyList.MEDIA_STORAGE_LIMIT,
    defaultlimit: "OPEN_DPP_DEFAULT_MEDIA_STORAGE_CAP",
    description: "Media storage in MB",
    countPerLimitUnit: BYTES_PER_MEGABYTE,
  },
  [PolicyKeyList.PASSPORT_CREATE_LIMIT]: {
    type: "limit",
    key: PolicyKeyList.PASSPORT_CREATE_LIMIT,
    defaultlimit: "OPEN_DPP_DEFAULT_MODEL_CREATE_CAP",
    description: "Models created",
    countPerLimitUnit: 1,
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

/** The keys of all Limits, which are the policies whose Usage can be recounted. */
export const LIMIT_KEYS: readonly PolicyKey[] = Object.values(PolicyDefinitions)
  .filter((rule) => rule.type === "limit")
  .map((rule) => rule.key);
