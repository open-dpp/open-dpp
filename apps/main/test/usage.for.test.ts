import type { INestApplicationContext } from "@nestjs/common";
import type { PolicyKey } from "@open-dpp/dto";
import { expect } from "vitest";
import { TransactionService } from "../src/database/transaction.service";
import { PolicyDefinitions } from "../src/policy/domain/policy-rules";
import { LimitRepository } from "../src/policy/infrastructure/limit.repository";
import { PolicyService } from "../src/policy/infrastructure/policy.service";
import { QuotaRepository } from "../src/policy/infrastructure/quota.repository";
import { UsageSourceRegistry } from "../src/policy/infrastructure/usage-source.registry";

/**
 * Registers a usage source that counts nothing for each of `keys`. For a test whose modules do
 * not include the owner of that data (passports, media or Members), so its Organizations have
 * none of it.
 */
export function registerEmptyUsageSources(
  app: INestApplicationContext,
  keys: readonly PolicyKey[],
): void {
  const registry = app.get(UsageSourceRegistry, { strict: false });
  for (const key of keys) {
    registry.register({ key, count: async () => 0 });
  }
}

/**
 * The Usage as the policy document holds it, in the unit of the limit. Reading it recounts,
 * resets and stores nothing: a policy that is missing, or that has no Usage yet, fails the test.
 */
export async function storedUsage(
  app: INestApplicationContext,
  organizationId: string,
  key: PolicyKey,
): Promise<number> {
  const repository =
    PolicyDefinitions[key].type === "quota"
      ? app.get(QuotaRepository, { strict: false })
      : app.get(LimitRepository, { strict: false });
  return (await repository.findOneByOrganizationIdAndKeyOrFail(organizationId, key)).getUsed();
}

/**
 * The stored Usage must be `expected`, and a Recount from the source data must find the same.
 * The Recount runs in a transaction that is rolled back, so it corrects nothing and logs nothing.
 */
export async function expectUsageToEqualRecount(
  app: INestApplicationContext,
  organizationId: string,
  key: PolicyKey,
  expected: number,
): Promise<void> {
  const policyService = app.get(PolicyService, { strict: false });
  const transactions = app.get(TransactionService, { strict: false });
  const rollback = new Error("rollback of the recount");

  const stored = await storedUsage(app, organizationId, key);
  let recounted: number | undefined;
  await transactions
    .withTransaction(async (options) => {
      recounted = (await policyService.recount(organizationId, key, options)).policy.getUsed();
      throw rollback;
    })
    .catch((error: unknown) => {
      if (error !== rollback) {
        throw error;
      }
    });

  expect({ stored, recounted }).toEqual({ stored: expected, recounted: expected });
}
