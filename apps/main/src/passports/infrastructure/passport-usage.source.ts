import { Injectable } from "@nestjs/common";
import { PolicyKeyList } from "@open-dpp/dto";
import { DbSessionOptions } from "../../database/query-options";
import {
  UsageSource,
  UsageSourceRegistry,
} from "../../policy/infrastructure/usage-source.registry";
import { PassportRepository } from "./passport.repository";

/** The Usage of the passport limit is the number of passports the Organization has. */
@Injectable()
export class PassportUsageSource implements UsageSource {
  readonly key = PolicyKeyList.PASSPORT_CREATE_LIMIT;

  constructor(
    private readonly passportRepository: PassportRepository,
    registry: UsageSourceRegistry,
  ) {
    registry.register(this);
  }

  async count(organizationId: string, options?: DbSessionOptions): Promise<number> {
    return await this.passportRepository.countByOrganizationId(organizationId, options);
  }
}
