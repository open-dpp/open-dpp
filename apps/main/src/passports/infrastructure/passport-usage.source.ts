import { Injectable } from "@nestjs/common";
import { PolicyKeyList } from "@open-dpp/dto";
import {
  UsageCountOptions,
  UsageSource,
  UsageSourceRegistry,
} from "../../policy/infrastructure/usage-source.registry";
import { PassportRepository } from "./passport.repository";

/**
 * The Usage of the passport quota is the number of passports that the Organization created in the
 * current year and still has.
 */
@Injectable()
export class PassportUsageSource implements UsageSource {
  readonly key = PolicyKeyList.PASSPORT_CREATE_LIMIT;

  constructor(
    private readonly passportRepository: PassportRepository,
    registry: UsageSourceRegistry,
  ) {
    registry.register(this);
  }

  async count(organizationId: string, options?: UsageCountOptions): Promise<number> {
    return await this.passportRepository.countByOrganizationId(organizationId, options);
  }
}
