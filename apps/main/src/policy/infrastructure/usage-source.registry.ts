import { Injectable } from "@nestjs/common";
import type { PolicyKey } from "@open-dpp/dto";
import { DbSessionOptions } from "../../database/query-options";

/**
 * Knows how to count the Usage of one Limit from the source data. The module that owns the data
 * provides it: passports, media and Members each count their own.
 */
export interface UsageSource {
  readonly key: PolicyKey;
  /** In counted units: passports, Members or bytes of media. */
  count: (organizationId: string, options?: DbSessionOptions) => Promise<number>;
}

/**
 * The usage sources of all Limits. A Recount goes through it, so the policy module reads no
 * collection of another module. A source registers itself when it is created.
 */
@Injectable()
export class UsageSourceRegistry {
  private readonly sources = new Map<PolicyKey, UsageSource>();

  register(source: UsageSource): void {
    const registered = this.sources.get(source.key);
    if (registered && registered !== source) {
      throw new Error(`A usage source for ${source.key} is already registered`);
    }
    this.sources.set(source.key, source);
  }

  async count(organizationId: string, key: PolicyKey, options?: DbSessionOptions): Promise<number> {
    const source = this.sources.get(key);
    if (!source) {
      throw new Error(`No usage source registered for ${key}`);
    }
    return await source.count(organizationId, options);
  }
}
