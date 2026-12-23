import { Injectable } from "@nestjs/common";
import { PolicyKeyList } from "@open-dpp/dto";
import { DbSessionOptions } from "../../../database/query-options";
import {
  UsageSource,
  UsageSourceRegistry,
} from "../../../policy/infrastructure/usage-source.registry";
import { MembersRepository } from "./adapters/members.repository";

/** The Usage of the member limit is the number of Members the Organization has. */
@Injectable()
export class MemberUsageSource implements UsageSource {
  readonly key = PolicyKeyList.ORGANIZATION_MEMBER_LIMIT;

  constructor(
    private readonly membersRepository: MembersRepository,
    registry: UsageSourceRegistry,
  ) {
    registry.register(this);
  }

  async count(organizationId: string, options?: DbSessionOptions): Promise<number> {
    return await this.membersRepository.countByOrganizationId(organizationId, options);
  }
}
